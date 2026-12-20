// Saas Bahu Cam engine: camera in, effects drawn on top, video and sound out.
// Shared by the web page and the Google Meet extension. Effects live in effects.js.
// No DOM HTML sinks are used, so it also runs on pages that enforce Trusted Types.
(function (root) {
  'use strict';
  if (root.SaasBahu) return;

  const node = typeof module !== 'undefined' && module.exports;
  const EFFECTS = node ? require('./effects.js') : root.SaasBahuEffects;
  const FACE = node ? require('./face.js') : root.SaasBahuFace;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  // Where to centre the crop, and how far to scale, so that no black border ever shows.
  // fx/fy are the face position in 0..1; the result is in source pixels.
  function cropFor(width, height, fx, fy, zoom, rot) {
    const cos = Math.abs(Math.cos(rot));
    const sin = Math.abs(Math.sin(rot));
    const scale = Math.max(zoom, cos + (width / height) * sin, cos + (height / width) * sin, 1);
    const halfX = (width * cos + height * sin) / 2 / scale;
    const halfY = (width * sin + height * cos) / 2 / scale;
    return {
      scale,
      x: halfX >= width / 2 ? width / 2 : clamp(fx * width, halfX, width - halfX),
      y: halfY >= height / 2 ? height / 2 : clamp(fy * height, halfY, height - halfY),
    };
  }

  // ---- Music: only files you add yourself ----------------------------------------------
  const sounds = new Map(); // effect name -> decoded audio
  let audio = null;
  let bus = null; // what a meeting mix listens to
  let speaker = null;
  let source = null;
  let request = 0;

  function audioContext() {
    if (audio) return audio;
    audio = new AudioContext();
    bus = audio.createGain();
    speaker = audio.createGain();
    bus.connect(speaker);
    speaker.connect(audio.destination);
    return audio;
  }

  // Saved per website (the studio and Meet each keep their own copy).
  function store(mode, action) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('saas-bahu-music', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('sounds');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('sounds', mode);
        const result = action(tx.objectStore('sounds'));
        tx.oncomplete = () => {
          db.close();
          resolve(result?.result);
        };
        tx.onerror = () => reject(tx.error);
      };
    });
  }

  // Quiet clips are turned up so their loudest point is near full volume.
  function loudness(buffer) {
    let peak = 0;
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      for (const v of buffer.getChannelData(c)) peak = Math.max(peak, Math.abs(v));
    }
    return peak > 0 ? Math.min(8, 0.9 / peak) : 1;
  }

  async function saveSound(name, file) {
    const bytes = await file.arrayBuffer();
    sounds.set(name, await audioContext().decodeAudioData(bytes.slice(0))); // throws on a bad file
    await store('readwrite', (s) => s.put(bytes, name));
  }

  // Removing your file brings back the built-in one, where there is one.
  async function removeSound(name) {
    sounds.delete(name);
    await store('readwrite', (s) => s.delete(name));
    await loadSound(name);
  }

  async function loadSound(name) {
    let bytes = await store('readonly', (s) => s.get(name));
    const builtIn = root.SaasBahuDefaults?.[name];
    if (!bytes && builtIn) bytes = Uint8Array.from(atob(builtIn), (c) => c.charCodeAt(0)).buffer;
    if (bytes) sounds.set(name, await audioContext().decodeAudioData(bytes));
  }

  async function loadSounds() {
    for (const name of Object.keys(EFFECTS)) await loadSound(name);
  }

  function stopSound() {
    request++;
    source?.stop();
    source = null;
  }

  function playSound(name) {
    stopSound();
    const effect = EFFECTS[name];
    const buffer = sounds.get(name);
    if (!buffer) return;
    // The speaker gain only mutes local playback; a meeting mix still receives the music.
    speaker.gain.value = settings.sound ? 1 : 0;
    const mine = request;
    const start = () => {
      if (mine !== request) return; // something newer was asked for while waking the audio
      const fader = audio.createGain();
      fader.connect(bus);
      // The music ends with the picture: fade over the last half second.
      const end = audio.currentTime + effect.duration;
      const boost = loudness(buffer);
      fader.gain.setValueAtTime(boost, audio.currentTime);
      fader.gain.setValueAtTime(boost, end - 0.6);
      fader.gain.linearRampToValueAtTime(0, end);
      source = audio.createBufferSource();
      source.buffer = buffer;
      source.connect(fader);
      source.start();
      source.stop(end);
    };
    if (audio.state === 'running') start();
    else audio.resume().then(start, () => {});
  }

  // ---- Controller ----------------------------------------------------------------------
  // flipText writes captions backwards, so they read correctly in a mirrored self-view.
  const settings = { sound: true, captions: true, logo: false, track: true, flipText: false };
  let current = null; // { id, name, start }
  let nextId = 1;
  let lastStart = 0;

  function trigger(name) {
    if (!EFFECTS[name]) return false;
    lastStart = performance.now();
    current = { id: nextId++, name, start: lastStart };
    playSound(name);
    return true;
  }

  function stopAll() {
    current = null;
    stopSound();
  }

  // ---- Renderer ------------------------------------------------------------------------
  function surface(width, height, options) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return [canvas, canvas.getContext('2d', options)];
  }

  function fit(canvas, width, height) {
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  function createRenderer(canvas) {
    const ctx = canvas.getContext('2d', { alpha: false });
    const [small, smallCtx] = surface(320, 180, { willReadFrequently: true }); // for face detection
    const [framed, framedCtx] = surface(2, 2); // camera picture cut to the window shape
    const [cut, cutCtx] = surface(2, 2); // the head, cut out with a soft edge

    const REST = { x: 0.5, y: 0.45, size: 0.22 };
    let face = Object.assign({}, REST);
    let found = false;
    let misses = 0;
    let aim = null; // manual override from a click
    let lock = null; // where the face was when the current effect started
    let seenId = 0;
    let count = 0;
    let mirrored = false;
    let aspect = null;

    function track(source, W, H) {
      const h = Math.round((small.width * H) / W);
      fit(small, small.width, h);
      smallCtx.drawImage(source, 0, 0, small.width, h);
      const hit = FACE.find(smallCtx.getImageData(0, 0, small.width, h).data, small.width, h);
      if (!hit) {
        if (++misses > 20) found = false;
        return;
      }
      misses = 0;
      // Jump to a newly found face; follow a known one smoothly.
      const step = found ? 0.45 : 1;
      for (const key of ['x', 'y', 'size']) face[key] += (hit[key] - face[key]) * step;
      found = true;
    }

    function makeKit(source, W, H, focus) {
      const mirrorX = (x) => (mirrored ? 1 - x : x);
      const spot = { x: mirrorX(focus.x) * W, y: focus.y * H, s: focus.size * W };

      // Draws the camera. Returns where the face ended up on screen.
      function camera({ zoom = 1, rot = 0, shake = 0, filter = 'none', alpha = 1 } = {}) {
        const crop = cropFor(W, H, focus.x, focus.y, zoom, rot);
        let dx = 0;
        let dy = 0;
        if (shake) {
          dx = (Math.random() - 0.5) * W * 0.05 * shake;
          dy = (Math.random() - 0.5) * H * 0.05 * shake;
        }
        const scale = crop.scale * (shake ? 1 + 0.08 * shake : 1); // covers the edges while shaking
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.filter = filter;
        if (mirrored) {
          ctx.translate(W, 0);
          ctx.scale(-1, 1);
        }
        ctx.translate(W / 2 + dx, H / 2 + dy);
        ctx.rotate(rot);
        ctx.scale(scale, scale);
        ctx.translate(-crop.x, -crop.y);
        ctx.drawImage(source, 0, 0, W, H);
        ctx.restore();
        const ox = (focus.x * W - crop.x) * scale;
        const oy = (focus.y * H - crop.y) * scale;
        const x = W / 2 + ox * Math.cos(rot) - oy * Math.sin(rot);
        const y = H / 2 + ox * Math.sin(rot) + oy * Math.cos(rot);
        return { x: mirrored ? W - x : x, y, s: focus.size * W * scale };
      }

      // A copy of the head alone, centred on (x, y), `size` times as big.
      let cutReady = false; // cut once per frame, however many copies are drawn
      function head(x, y, size, turn) {
        const r = Math.round(focus.size * W * 0.74);
        if (!cutReady) cutOut(r);
        cutReady = true;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(turn);
        ctx.scale(size, size);
        ctx.drawImage(cut, -r, -r);
        ctx.restore();
      }

      function cutOut(r) {
        fit(cut, r * 2, r * 2);
        cutCtx.globalCompositeOperation = 'source-over';
        cutCtx.clearRect(0, 0, r * 2, r * 2);
        cutCtx.save();
        if (mirrored) {
          cutCtx.translate(r * 2, 0);
          cutCtx.scale(-1, 1);
        }
        cutCtx.drawImage(source, focus.x * W - r, focus.y * H - r, r * 2, r * 2, 0, 0, r * 2, r * 2);
        cutCtx.restore();
        // Keep a narrow oval, feathered at the rim, so little background comes along.
        cutCtx.globalCompositeOperation = 'destination-in';
        cutCtx.save();
        cutCtx.translate(r, r);
        cutCtx.scale(0.72, 1);
        const g = cutCtx.createRadialGradient(0, 0, r * 0.74, 0, 0, r);
        g.addColorStop(0, 'rgba(0,0,0,1)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        cutCtx.fillStyle = g;
        cutCtx.beginPath();
        cutCtx.arc(0, 0, r, 0, Math.PI * 2);
        cutCtx.fill();
        cutCtx.restore();
      }

      return { ctx, W, H, face: spot, camera, head, text, flip: settings.flipText };
    }

    function text(words, x, y, size, fill = '#ffd75e', font = '"Arial Rounded MT Bold", system-ui, sans-serif') {
      if (!settings.captions) return;
      ctx.save();
      ctx.translate(x, y);
      if (settings.flipText) ctx.scale(-1, 1);
      ctx.font = `900 ${size}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = size * 0.2;
      ctx.strokeStyle = '#1a0a00';
      ctx.strokeText(words, 0, 0, canvas.width * 0.94);
      ctx.fillStyle = fill;
      ctx.fillText(words, 0, 0, canvas.width * 0.94);
      ctx.restore();
    }

    function render(source, W, H, now) {
      if (aspect && Math.abs(W / H - aspect) > 0.01) {
        const w = 2 * Math.round(Math.min(W, H * aspect) / 2);
        const h = 2 * Math.round(Math.min(H, W / aspect) / 2);
        fit(framed, w, h);
        framedCtx.drawImage(source, (W - w) / 2, (H - h) / 2, w, h, 0, 0, w, h);
        source = framed;
        W = w;
        H = h;
      }
      fit(canvas, W, H);
      if (settings.track && !aim && count++ % 3 === 0) track(source, W, H);
      const effect = current && EFFECTS[current.name];
      const t = effect ? (now - current.start) / 1000 : -1;
      const kit = makeKit(source, W, H, aim || (settings.track ? face : REST));
      if (!effect || t < 0 || t >= effect.duration) {
        lock = null;
        kit.camera();
      } else {
        if (current.id !== seenId || !lock) {
          seenId = current.id;
          lock = Object.assign({}, aim || (settings.track ? face : REST));
        }
        // The zoom holds still on where you were; drawn-on filters follow your head.
        const focus = current.name === 'triple' || current.name === 'alien' ? lock : aim || face;
        effect.draw(makeKit(source, W, H, focus), t);
        ctx.filter = 'none';
      }
      if (settings.logo) text('★ SAAS BAHU TV', W * 0.87, H * 0.07, H * 0.042);
    }

    return {
      render,
      setAspect(ratio) {
        aspect = ratio;
      },
      setMirror(on) {
        mirrored = on;
      },
      setAim(point) {
        aim = point && Object.assign({ size: face.size }, point);
        if (aim) lock = aim;
      },
      get face() {
        return aim || face;
      },
    };
  }

  // Camera stream in, effected video track out. Driven by camera frames rather than
  // requestAnimationFrame, so it keeps running while the tab is in the background.
  function createPipeline(rawStream) {
    const rawTrack = rawStream.getVideoTracks()[0];
    const canvas = document.createElement('canvas');
    const settingsNow = rawTrack.getSettings();
    canvas.width = settingsNow.width || 1280;
    canvas.height = settingsNow.height || 720;
    const renderer = createRenderer(canvas);
    let stopped = false;
    let outTrack;
    let cleanup = () => {};

    function safeRender(source, W, H) {
      try {
        renderer.render(source, W, H, performance.now());
      } catch (error) {
        console.warn('[saas-bahu] render failed', error);
      }
    }

    if (root.MediaStreamTrackProcessor && root.MediaStreamTrackGenerator) {
      const reader = new MediaStreamTrackProcessor({ track: rawTrack }).readable.getReader();
      const generator = new MediaStreamTrackGenerator({ kind: 'video' });
      const writer = generator.writable.getWriter();
      outTrack = generator;
      cleanup = () => {
        reader.cancel().catch(() => {});
        writer.close().catch(() => {});
      };
      (async () => {
        while (!stopped) {
          const { value: frame, done } = await reader.read();
          if (done) {
            if (!stopped) {
              shutDown();
              generator.dispatchEvent(new Event('ended'));
            }
            break;
          }
          try {
            safeRender(frame, frame.displayWidth, frame.displayHeight);
            await writer.write(new VideoFrame(canvas, { timestamp: frame.timestamp }));
          } finally {
            frame.close();
          }
        }
      })().catch((error) => {
        if (!stopped) console.warn('[saas-bahu] video loop ended', error);
      });
    } else {
      const video = document.createElement('video');
      video.muted = true;
      video.srcObject = rawStream;
      video.play();
      const timer = setInterval(() => {
        if (video.videoWidth) safeRender(video, video.videoWidth, video.videoHeight);
      }, 33);
      outTrack = canvas.captureStream(30).getVideoTracks()[0];
      cleanup = () => {
        clearInterval(timer);
        video.srcObject = null;
      };
    }

    function shutDown() {
      if (stopped) return;
      stopped = true;
      cleanup();
      rawTrack.stop();
    }

    return {
      track: outTrack,
      rawTrack,
      canvas,
      setAim: renderer.setAim,
      setAspect: renderer.setAspect,
      setMirror: renderer.setMirror,
      get face() {
        return renderer.face;
      },
      stop: shutDown,
    };
  }

  const api = {
    EFFECTS,
    settings,
    cropFor,
    trigger,
    stopAll,
    saveSound,
    removeSound,
    loadSounds,
    hasSound: (name) => sounds.has(name),
    createPipeline,
    createRenderer,
    audioContext,
    get lastStart() {
      return lastStart;
    },
    get soundBus() {
      audioContext();
      return bus;
    },
    get playing() {
      return current && (performance.now() - current.start) / 1000 < EFFECTS[current.name].duration ? current.name : null;
    },
  };

  if (node) module.exports = api;
  else root.SaasBahu = api;
})(typeof window !== 'undefined' ? window : globalThis);

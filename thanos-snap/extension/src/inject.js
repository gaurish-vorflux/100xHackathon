// Runs in the meeting page. Swaps the camera track for a processed one,
// watches for the snap, and plays the dust effect.
(() => {
  const ns = globalThis.__thanos;
  const Vision = globalThis.__thanosVision;
  const Factory = globalThis.ModuleFactory; // MediaPipe clears this after each load
  if (!globalThis.MediaStreamTrackProcessor || !globalThis.MediaStreamTrackGenerator) return;

  const DISSOLVE = 2.4; // seconds
  const HOLD = 2.2; // wait for the last dust, then act
  const RETURN = 1.2;

  let config = { after: 'leave', gesture: true };
  let base = null;
  let vision = null;
  let loading = false;
  let scene = null;
  let cameraId = null;
  let livePipelines = 0;

  // phase: visible -> dissolving -> gone -> returning -> visible
  const state = { phase: 'visible', since: 0, acted: false, cooldownUntil: 0, captureAt: 0, black: false };
  const detectSnap = ns.createSnapDetector();

  const [work, workCtx] = makeCanvas();
  const [handsInput, handsCtx] = makeCanvas();

  function makeCanvas() {
    const element = new OffscreenCanvas(2, 2);
    return [element, element.getContext('2d', { willReadFrequently: true })];
  }

  // A small message only you can see (it is not part of the video).
  let toastElement = null;
  let toastTimer = 0;
  function toast(text, ms = 2500) {
    if (!document.body) return;
    if (!toastElement) {
      toastElement = document.createElement('div');
      toastElement.id = 'thanos-toast';
      toastElement.style.cssText = 'position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:2147483647;padding:8px 16px;border-radius:20px;background:#2a1a3a;color:#ffd978;font:14px system-ui;pointer-events:none';
    }
    toastElement.textContent = text;
    document.body.append(toastElement);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastElement.remove(), ms);
  }

  async function loadVision() {
    if (vision || loading || !base) return;
    loading = true;
    const fileset = { wasmLoaderPath: '', wasmBinaryPath: `${base}vendor/vision_wasm_internal.wasm` };
    const create = async (Task, model, options) => {
      for (const delegate of ['GPU', 'CPU']) {
        try {
          globalThis.ModuleFactory = Factory;
          return await Task.createFromOptions(fileset, {
            ...options,
            baseOptions: { modelAssetPath: `${base}models/${model}`, delegate },
            runningMode: 'VIDEO',
          });
        } catch (error) {
          if (delegate === 'CPU') throw error;
        }
      }
    };
    try {
      const hands = await create(Vision.HandLandmarker, 'hand_landmarker.task', { numHands: 2 });
      const segmenter = await create(Vision.ImageSegmenter, 'selfie_segmenter.tflite', {
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      });
      vision = { hands, segmenter };
      console.log('[thanos] models ready');
      toast('🟣 Thanos Snap ready');
    } catch (error) {
      console.error('[thanos] could not load models', error);
      toast('Thanos Snap could not start. See the console.', 6000);
      loading = false;
    }
  }

  let lastStamp = 0;
  const stamp = () => (lastStamp = Math.max(lastStamp + 1, performance.now()));

  function personMask(source) {
    work.width = scene.mw;
    work.height = scene.mh;
    workCtx.drawImage(source, 0, 0, scene.mw, scene.mh);
    let mask = null;
    vision.segmenter.segmentForVideo(work, stamp(), (result) => {
      mask = result.confidenceMasks[0].getAsFloat32Array().slice();
    });
    return mask;
  }

  let lastHands = 0;
  let lastLearn = 0;
  let wasArmed = false;
  function watch(source, width, height, now) {
    if (config.gesture && now - lastHands > 70 && now > state.cooldownUntil) {
      lastHands = now;
      handsInput.width = 640;
      handsInput.height = Math.round((640 * height) / width);
      handsCtx.drawImage(source, 0, 0, handsInput.width, handsInput.height);
      const result = vision.hands.detectForVideo(handsInput, stamp());
      let armed = false;
      let snapped = false;
      result.landmarks.forEach((landmarks, i) => {
        const key = result.handedness?.[i]?.[0]?.categoryName ?? i;
        const hand = detectSnap(key, landmarks, width / height, now);
        armed ||= hand.armed;
        snapped ||= hand.snapped;
      });
      if (armed && !wasArmed && state.phase === 'visible') toast('🫰 Ready… snap!', 900);
      wasArmed = armed;
      if (snapped) {
        const canReturn = state.phase === 'gone' && config.after === 'stay';
        if (state.phase === 'visible' || canReturn) snap();
      }
    }
    if (state.phase === 'visible' && now - lastLearn > 400) {
      lastLearn = now;
      scene.learn(source, personMask(source));
    }
  }

  function snap() {
    if (!livePipelines) {
      if (window === window.top) toast('Turn your camera on first');
      return;
    }
    if (!vision) return toast('Still loading, try again in a second');
    const now = performance.now();
    if (state.phase === 'visible') {
      Object.assign(state, { phase: 'dissolving', since: now, acted: false, black: false, fresh: true });
      console.log('[thanos] snap');
    } else if (state.phase === 'gone') {
      Object.assign(state, { phase: 'returning', since: now, black: false });
    }
  }

  function afterSnap() {
    console.log(`[thanos] gone, action: ${config.after}`);
    if (config.after === 'leave') {
      if (ns.leaveMeeting()) state.resetOnNextCamera = true;
      else toast('Could not find the Leave button. You are still invisible.', 6000);
    } else if (config.after === 'camera-off') {
      if (ns.turnCameraOff()) state.resetOnNextCamera = true;
      else state.black = true;
    }
  }

  let lastDraw = 0;
  // Returns true if it drew a replacement picture onto ctx.
  function render(ctx, width, height, source, now) {
    const dt = Math.min(0.1, (now - lastDraw) / 1000);
    lastDraw = now;
    const elapsed = (now - state.since) / 1000;

    if (state.black) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, width, height);
      return true;
    }
    if (state.phase === 'dissolving') {
      if (state.fresh) {
        scene.prepare(source);
        state.fresh = false;
      }
      const progress = Math.min(1, elapsed / DISSOLVE);
      scene.draw(ctx, width, height, source, personMask(source), progress, dt);
      if (elapsed >= DISSOLVE + HOLD) {
        state.phase = 'gone';
        if (!state.acted) {
          state.acted = true;
          afterSnap();
        }
      }
      return true;
    }
    if (state.phase === 'gone') {
      ctx.drawImage(scene.backdrop, 0, 0, width, height);
      return true;
    }
    if (state.phase === 'returning') {
      const progress = Math.max(0, 1 - elapsed / RETURN);
      scene.draw(ctx, width, height, source, personMask(source), progress, dt);
      if (progress === 0) {
        state.phase = 'visible';
        state.cooldownUntil = now + 2000;
      }
      return true;
    }
    return false;
  }

  function sceneFor(width, height) {
    if (scene && Math.abs(scene.width / scene.height - width / height) < 0.02) return;
    scene = new ns.Scene(width, height);
    if (state.phase !== 'visible') state.fresh = true;
  }

  async function run(raw, generator) {
    const reader = new MediaStreamTrackProcessor({ track: raw }).readable.getReader();
    const writer = generator.writable.getWriter();
    const output = new OffscreenCanvas(2, 2);
    let outputCtx = null;
    let failed = false;
    livePipelines++;
    try {
      for (;;) {
        const { value: frame, done } = await reader.read();
        if (done) break;
        let replacement = null;
        try {
          const width = frame.displayWidth, height = frame.displayHeight;
          const now = performance.now();
          if (vision && !failed) {
            sceneFor(width, height);
            if (state.captureAt && now >= state.captureAt) {
              state.captureAt = 0;
              scene.capture(frame);
              toast('Room saved. Come back!');
            }
            watch(frame, width, height, now);
            if (output.width !== width || output.height !== height) {
              output.width = width;
              output.height = height;
            }
            outputCtx ||= output.getContext('2d');
            if (render(outputCtx, width, height, frame, now)) {
              replacement = new VideoFrame(output, { timestamp: frame.timestamp });
            }
          }
        } catch (error) {
          // Never break the camera: fall back to the untouched picture.
          failed = true;
          console.error('[thanos] effect failed, passing camera through', error);
        }
        if (replacement) frame.close();
        await writer.write(replacement || frame);
      }
      await writer.close();
    } catch {
      // The meeting stopped the track.
    } finally {
      livePipelines--;
      reader.cancel().catch(() => {});
    }
  }

  // Make the processed track look and behave like the real camera track.
  function disguise(track, raw, shared) {
    shared.count++;
    let stopped = false;
    const nativeStop = track.stop.bind(track);
    const nativeClone = track.clone.bind(track);
    Object.defineProperty(track, 'label', { get: () => raw.label });
    for (const name of ['getSettings', 'getCapabilities', 'getConstraints', 'applyConstraints']) {
      if (raw[name]) Object.defineProperty(track, name, { value: raw[name].bind(raw) });
    }
    Object.defineProperty(track, 'stop', {
      value: () => {
        nativeStop();
        if (stopped) return;
        stopped = true;
        if (--shared.count === 0) raw.stop(); // turns the camera light off
      },
    });
    Object.defineProperty(track, 'clone', { value: () => disguise(nativeClone(), raw, shared) });
    return track;
  }

  function process(raw) {
    const generator = new MediaStreamTrackGenerator({ kind: 'video' });
    const id = raw.getSettings().deviceId;
    if (cameraId && id !== cameraId) scene = null;
    cameraId = id;
    // A new camera session after leaving or switching off: be visible again.
    if (state.resetOnNextCamera) Object.assign(state, { phase: 'visible', resetOnNextCamera: false, black: false });
    run(raw, generator);
    return disguise(generator, raw, { count: 0 });
  }

  // The local showcase supplies its own video track instead of intercepting a call.
  if (document.currentScript?.hasAttribute('data-practice')) {
    base = new URL('../', document.currentScript.src).href;
    ns.practice = {
      async start(track, useGesture) {
        config.gesture = useGesture;
        scene = null;
        await loadVision();
        if (!vision) throw new Error('The local gesture models could not load.');
        return process(track);
      },
      command,
      get phase() { return state.phase; },
    };
    return;
  }

  const original = MediaDevices.prototype.getUserMedia;
  MediaDevices.prototype.getUserMedia = async function getUserMedia(constraints) {
    const stream = await original.call(this, constraints);
    const [raw] = stream.getVideoTracks();
    if (!raw) return stream;
    loadVision();
    try {
      return new MediaStream([process(raw), ...stream.getAudioTracks()]);
    } catch (error) {
      console.error('[thanos] could not wrap camera', error);
      return stream;
    }
  };

  function command(name) {
    if (name === 'snap') snap();
    if (name === 'capture' && livePipelines) {
      state.captureAt = performance.now() + 4000;
      toast('Step out of the picture! Capturing in 4 seconds…', 3800);
    }
  }

  window.addEventListener('keydown', (event) => {
    if (!event.altKey || !event.shiftKey || event.repeat) return;
    const name = { KeyT: 'snap', KeyB: 'capture' }[event.code];
    if (!name) return;
    event.preventDefault();
    command(name);
  }, true);

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.data?.source !== 'thanos-bridge') return;
    if (event.data.type === 'config') {
      base = event.data.base;
      config = event.data.config;
      if (livePipelines) loadVision();
    }
    if (event.data.type === 'command') command(event.data.command);
  });
  window.postMessage({ source: 'thanos-page' }, '*');
})();

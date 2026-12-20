const $ = (selector) => document.querySelector(selector);
const camera = $('#camera');
const output = $('#output');
const video = $('video');
const source = $('#source');
const status = $('#status');
const snap = document.body.classList.contains('snap');
const guest = new Image();
guest.src = 'guest.webp';
let rawStream, processing, ready, switching, ended;
let renderGuest, play, stop, monitor;

function load(name) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = name + '.js';
    script.dataset.practice = '';
    script.onload = resolve;
    script.onerror = () => reject(new Error('Could not load ' + name));
    document.head.append(script);
  });
}

function release() {
  clearInterval(monitor);
  processing?.stop();
  processing = null;
  rawStream?.getTracks().forEach((track) => track.stop());
  rawStream = null;
  video.srcObject = null;
  video.hidden = true;
  output.hidden = false;
  document.body.classList.remove('live');
  source.textContent = 'Sample guest';
  $('#camera span').textContent = 'Use my camera';
  $('#capture').hidden = true;
}
window.addEventListener('pagehide', () => {
  ended = true;
  stop?.();
  release();
});

function switchMode(busy) {
  switching = busy;
  camera.disabled = busy;
  $('#snap').disabled = busy;
  $('#play').disabled = busy;
}

camera.onclick = async () => {
  if (switching || ended) return;
  stop();
  if (rawStream) {
    release();
    renderGuest();
    status.textContent = '';
    return;
  }
  switchMode(true);
  status.textContent = 'Waiting for camera access…';
  try {
    rawStream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    if (ended) return release();
    let track;
    if (snap) {
      status.textContent = 'Loading hand tracking on this device…';
      if (!ready) {
        const dir = '/thanos-snap/extension/';
        for (const file of [
          'vendor/vision_wasm_internal',
          'vendor/vision_bundle',
          'src/gesture',
          'src/sites',
          'src/inject',
        ]) {
          await load(dir + file);
        }
        ready = true;
      }
      track = await window.__thanos.practice.start(rawStream.getVideoTracks()[0], true);
      processing = track;
      monitor = setInterval(() => {
        if (window.__thanos.practice.phase === 'dissolving') switchMode(true);
      }, 100);
      $('#capture').hidden = false;
      $('#tip').textContent =
        'Face your palm toward the camera. Pinch your thumb and middle finger, hold, then snap.';
    } else {
      processing = window.SaasBahu.createPipeline(rawStream);
      processing.setAspect(16 / 9);
      track = processing.track;
    }
    if (ended) return release();
    video.srcObject = new MediaStream([track]);
    video.hidden = false;
    await video.play();
    output.hidden = true;
    document.body.classList.add('live');
    source.textContent = 'Your camera';
    $('#camera span').textContent = 'Use sample guest';
    status.textContent = 'Processed on this device. No video is uploaded.';
  } catch (error) {
    console.warn(error);
    status.textContent = rawStream
      ? 'Live processing needs Chrome. The sample is still available.'
      : 'Camera unavailable. Allow access and retry, or use the sample guest.';
    release();
    renderGuest();
  } finally {
    switchMode(false);
  }
};

async function setupDrama() {
  const base = '/saas-bahu-cam/extension/';
  for (const file of ['drama', 'facedata', 'face', 'effects', 'engine']) await load(base + file);
  const sb = window.SaasBahu;
  const names = Object.keys(sb.EFFECTS);
  let selected = 0,
    animation;
  // The cutouts use source pixels, so each preview needs a matching input size.
  const sample = await createImageBitmap(guest, { resizeWidth: 1280, resizeHeight: 720 });
  const thumb = await createImageBitmap(guest, { resizeWidth: 320, resizeHeight: 180 });
  const renderer = sb.createRenderer(output);
  const aim = { x: 0.496, y: 0.366, size: 0.224 };
  renderer.setAim(aim);
  renderGuest = () => renderer.render(sample, 1280, 720, performance.now());
  sb.settings.captions = false;
  const buttons = names.map((name, i) => {
    const button = document.createElement('button');
    const poster = document.createElement('canvas');
    const label = document.createElement('span');
    const shortcut = document.createElement('kbd');
    label.textContent = sb.EFFECTS[name].label;
    shortcut.textContent = (i + 1) % 10;
    button.append(poster, label, shortcut);
    $('#effects').append(button);
    button.setAttribute('aria-pressed', i === selected);
    button.onclick = () => play(i);
    // Use the same effect code for the contact sheet as for the live video.
    const frame = sb.createRenderer(poster);
    frame.setAim(aim);
    sb.trigger(name);
    const seconds = [3, 3.1, 3.2, 4.2, 2.4, 2.4, 2.24, 4, 3, 4][i];
    frame.render(thumb, 320, 180, sb.lastStart + seconds * 1000);
    return button;
  });
  sb.stopAll();
  sb.settings.captions = true;
  thumb.close();
  renderGuest();
  sb.loadSounds().catch(() => {
    status.textContent = 'Sound is unavailable in this browser.';
  });
  function update() {
    if (!rawStream) renderGuest();
    const progress = sb.playing
      ? (performance.now() - sb.lastStart) / (sb.EFFECTS[sb.playing].duration * 1000)
      : 0;
    $('#progress').style.transform = 'scaleX(' + progress + ')';
    if (sb.playing) animation = requestAnimationFrame(update);
  }
  play = (i = selected) => {
    if (switching) return;
    selected = i;
    sb.audioContext().resume();
    sb.trigger(names[i]);
    $('#play span').textContent = sb.EFFECTS[names[i]].label;
    buttons.forEach((button, k) => button.setAttribute('aria-pressed', i === k));
    cancelAnimationFrame(animation);
    update();
  };
  stop = () => {
    sb.stopAll();
    cancelAnimationFrame(animation);
    update();
  };
  $('#play').onclick = () => play();
  $('#stop').onclick = stop;
  $('#captions').onchange = (e) => {
    sb.settings.captions = e.target.checked;
  };
  $('#sound').onchange = (e) => {
    sb.settings.sound = e.target.checked;
    if (sb.soundBus) sb.soundBus.gain.value = sb.settings.sound ? 1 : 0;
    if (sb.settings.sound && sb.playing) play();
  };
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (/^[0-9]$/.test(e.key)) play((Number(e.key) + 9) % 10);
    if (e.code === 'KeyX') stop();
  });
}

// The fixed guest uses an authored silhouette and a matching empty-room plate.
// Live video uses the extension's real segmentation and hand models.
function guestMask(scene) {
  const canvas = document.createElement('canvas');
  canvas.width = scene.mw;
  canvas.height = scene.mh;
  const ctx = canvas.getContext('2d');
  ctx.scale(scene.mw / 1672, scene.mh / 941);
  ctx.fill(
    new Path2D(
      'M254 941Q315 682 415 603L637 479Q575 427 591 235Q614 34 835 32Q1071 22 1076 270Q1093 400 1007 480L1210 586Q1332 625 1420 941Z',
    ),
  );
  return new Float32Array(ctx.getImageData(0, 0, scene.mw, scene.mh).data.filter((_, i) => i % 4 === 3)).map(
    (alpha) => alpha / 255,
  );
}

async function setupSnap() {
  document.title = 'Thanos Snap';
  const room = new Image();
  room.src = 'room.webp';
  await Promise.all([room.decode(), load('/thanos-snap/extension/src/effect')]);
  const { width, height } = output;
  const ctx = output.getContext('2d');
  const scene = new window.__thanos.Scene(width, height);
  scene.capture(room);
  const mask = guestMask(scene);
  const tip = $('#tip').textContent;
  let animation;
  renderGuest = () => {
    ctx.drawImage(guest, 0, 0, width, height);
    $('#tip').textContent = tip;
  };
  renderGuest();
  const leave = () => {
    ended = true;
    stop();
    release();
    switchMode(true);
    $('#ending').hidden = false;
    source.hidden = true;
    status.textContent = '';
    $('#leave').hidden = true;
    $('#tip').textContent = 'The call is over. Rejoin to try it again.';
    $('#replay').focus({ preventScroll: true });
  };
  play = () => {
    if (switching || ended) return;
    switchMode(true);
    if (rawStream) {
      window.__thanos.practice.command('snap');
      return;
    }
    const start = performance.now();
    let last = start;
    scene.prepare(guest);
    function draw(now) {
      const elapsed = (now - start) / 1000;
      scene.draw(ctx, width, height, guest, mask, Math.min(1, elapsed / 2.4), Math.min(0.1, (now - last) / 1000));
      last = now;
      if (elapsed < 4.6) animation = requestAnimationFrame(draw);
      else leave();
    }
    animation = requestAnimationFrame(draw);
  };
  stop = () => {
    cancelAnimationFrame(animation);
    clearInterval(monitor);
  };
  $('#snap').onclick = () => play();
  $('#leave').onclick = leave;
  $('#replay').onclick = () => location.reload();
  $('#capture').onclick = () => window.__thanos.practice.command('capture');
}

window.addEventListener('keydown', (event) => {
  if (event.code !== 'Space' || event.repeat || event.target.matches('input,button:focus-visible')) return;
  event.preventDefault();
  play?.();
});
try {
  await guest.decode();
  await (snap ? setupSnap() : setupDrama());
  switchMode(false);
} catch (error) {
  status.textContent = 'Preview unavailable. Restart this demo in Chrome.';
  console.error(error);
}

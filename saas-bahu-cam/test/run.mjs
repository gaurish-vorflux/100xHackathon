// End-to-end test in headless Chrome with a fake camera. No packages needed.
// Run: node test/run.mjs      Frames are saved to $OUT (default: a temp folder).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { drawFace } from './face.mjs';

const root = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
global.window = global; // the face data file assigns to window
require('../extension/facedata.js');
const FACEDATA = global.SaasBahuFaceData;
delete global.window;
global.SaasBahuFaceData = FACEDATA;
const SB = require('../extension/engine.js');
const FACEFIND = require('../extension/face.js');
const out = process.env.OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'sbc-'));
fs.mkdirSync(out, { recursive: true });
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const NAMES = ['triple', 'monkey', 'thug', 'alien', 'bighead', 'lasers', 'cloud', 'clones', 'underwater', 'money'];
const WITH_SOUND = ['triple', 'monkey'];

// ---- Pure logic ------------------------------------------------------------------------
assert.deepEqual(Object.keys(SB.EFFECTS), NAMES);
for (let t = 0; t < SB.EFFECTS.triple.duration; t += 0.01) {
  const s = SB.EFFECTS.triple.state(t);
  for (const v of Object.values(s)) if (typeof v === 'number') assert.ok(Number.isFinite(v));
  // Every corner of the output must come from inside the camera picture.
  for (const [fx, fy] of [[0, 0], [1, 1], [0.5, 0.42], [0.9, 0.1]]) {
    const c = SB.cropFor(1280, 720, fx, fy, s.zoom, s.rot);
    for (const [dx, dy] of [[-640, -360], [640, -360], [-640, 360], [640, 360]]) {
      const x = c.x + (dx * Math.cos(-s.rot) - dy * Math.sin(-s.rot)) / c.scale;
      const y = c.y + (dx * Math.sin(-s.rot) + dy * Math.cos(-s.rot)) / c.scale;
      assert.ok(x > -0.01 && x < 1280.01 && y > -0.01 && y < 720.01, `border shows at ${t}`);
    }
  }
}
console.log('ok  ten effects; triple zoom never shows a border');

// ---- Fake camera: a drawn face, off centre to the left ----------------------------------
const W = 1280; // the size a real webcam gives, so frame rates mean something
const H = 720;
const FACE = { x: 0.34, y: 0.5, size: 0.2 };
const gray = drawFace(W, H, FACE.x * W, FACE.y * H, FACE.size * W);
{
  const rgba = new Uint8ClampedArray(320 * 180 * 4);
  drawFace(320, 180, FACE.x * 320, FACE.y * 180, FACE.size * 320).forEach((v, i) => rgba.set([v, v, v, 255], i * 4));
  const hit = FACEFIND.find(rgba, 320, 180);
  assert.ok(hit && Math.abs(hit.x - FACE.x) < 0.04 && Math.abs(hit.y - FACE.y) < 0.08, `detector: ${JSON.stringify(hit)}`);
  assert.equal(FACEFIND.find(new Uint8ClampedArray(320 * 180 * 4).fill(120), 320, 180), null);
  console.log('ok  face detector finds the face, and nothing on a blank wall');
}
const y4m = path.join(out, 'face.y4m');
{
  const Y = Buffer.from(Uint8ClampedArray.from(gray).buffer);
  const U = Buffer.alloc((W * H) / 4, 128);
  const V = Buffer.alloc((W * H) / 4, 128);
  for (let y = 0; y < H / 2; y++) {
    for (let x = 0; x < W / 2; x++) {
      const v = gray[y * 2 * W + x * 2];
      const skin = v > 135;
      U[y * (W / 2) + x] = skin ? 110 : 138;
      V[y * (W / 2) + x] = skin ? 150 : 120;
    }
  }
  const frame = [Buffer.from('FRAME\n'), Y, U, V];
  fs.writeFileSync(y4m, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F30:1 Ip A1:1 C420jpeg\n`), ...Array(10).fill(frame).flat()]));
}

// ---- Server: the studio, plus a stand-in Meet page with Trusted Types enforced ----------
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/meet') {
    res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Security-Policy': "require-trusted-types-for 'script'" });
    res.end('<!DOCTYPE html><title>meet stand-in</title><body></body>');
    return;
  }
  const file = url === '/' ? 'index.html' : /^\/extension\/\w+\.js$/.test(url) ? url.slice(1) : null;
  if (!file) return void res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': file.endsWith('js') ? 'text/javascript' : 'text/html; charset=utf-8' });
  res.end(fs.readFileSync(path.join(root, file)));
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const base = `http://localhost:${server.address().port}`;

// ---- Chrome over the DevTools protocol --------------------------------------------------
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sbc-profile-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
  '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
  `--use-file-for-fake-video-capture=${y4m}`, '--autoplay-policy=no-user-gesture-required',
  '--window-size=1100,900', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
let socket;
const errors = [];
try {
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await sleep(100);
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
  let page;
  for (let i = 0; i < 50 && !page; i++) {
    page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
    if (!page) await sleep(100);
  }
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
  const pending = new Map();
  let id = 0;
  socket.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.id) pending.get(msg.id)?.(msg);
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description);
    if (msg.method === 'Runtime.consoleAPICalled' && ['warning', 'error'].includes(msg.params.type)) {
      errors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
    }
  };
  const send = (method, params = {}) => new Promise((done, fail) => {
    const n = ++id;
    const timer = setTimeout(() => fail(new Error(`timeout: ${method}`)), 90000); // the sound check is one long call
    pending.set(n, (m) => { clearTimeout(timer); m.error ? fail(new Error(m.error.message)) : done(m.result); });
    socket.send(JSON.stringify({ id: n, method, params }));
  });
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const open = async (url) => {
    await send('Page.navigate', { url });
    await sleep(700);
  };
  const savePng = (name, dataUrl) => fs.writeFileSync(path.join(out, name), Buffer.from(dataUrl.split(',')[1], 'base64'));
  await send('Runtime.enable');
  await send('Page.enable');

  // Web page
  const shot = async (name) => fs.writeFileSync(path.join(out, name), Buffer.from((await send('Page.captureScreenshot')).data, 'base64'));
  await open(`${base}/`);
  for (let i = 0; i < 100 && !(await run(`document.getElementById('preview').videoWidth > 0`)); i++) await sleep(100);
  const view = await run(`({ video: preview.videoWidth / preview.videoHeight, window: innerWidth / innerHeight })`);
  assert.ok(Math.abs(view.video - view.window) < 0.02, `video does not fill the window: ${JSON.stringify(view)}`);
  for (let i = 0; i < 60 && !(await run(`SaasBahu.playing`)); i++) await sleep(100);
  assert.equal(await run(`SaasBahu.playing`), 'triple', 'no demo after reload');
  console.log('ok  reload starts the camera full screen and plays the demo');

  const ui = await run(`(async () => {
    const shadow = document.getElementById('saas-bahu-ui').shadowRoot;
    const side = shadow.querySelector('aside');
    const press = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    press('KeyM'); const opened = side.classList.contains('open');
    shadow.querySelector('[data-effect="monkey"]').click();
    const picked = { playing: SaasBahu.playing, closed: !side.classList.contains('open') };
    press('KeyX'); press('Space'); const space = SaasBahu.playing;
    press('Digit4'); const four = SaasBahu.playing; press('KeyX');
    return { opened, picked, space, four, stopped: SaasBahu.playing, rows: side.querySelectorAll('[data-effect]').length,
      backwards: SaasBahu.settings.flipText };
  })()`);
  assert.deepEqual(ui, { opened: true, picked: { playing: 'monkey', closed: true }, space: 'monkey', four: 'alien',
    stopped: null, rows: 10, backwards: false });
  console.log('ok  sidebar and keys work');
  const auto = await run(`(async () => {
    const press = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    press('KeyA');
    const before = SaasBahu.lastStart;
    for (let i = 0; i < 120 && SaasBahu.lastStart === before; i++) await new Promise(r => setTimeout(r, 100));
    const playing = SaasBahu.playing; press('KeyX'); return playing;
  })()`);
  assert.equal(auto, 'triple');
  console.log('ok  auto mode fires the triple zoom by itself');

  // Meet stand-in with the extension scripts injected the way Chrome would
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'extension/manifest.json'), 'utf8'));
  for (const f of manifest.content_scripts[0].js) {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: fs.readFileSync(path.join(root, 'extension', f), 'utf8') });
  }
  await open(`${base}/meet`);
  const devices = await run(`navigator.mediaDevices.getUserMedia({ video: true }).then(s => (s.getTracks().forEach(t => t.stop()), navigator.mediaDevices.enumerateDevices())).then(l => l.map(d => d.kind + ':' + d.label))`);
  assert.ok(devices.includes('videoinput:Saas Bahu Cam'), `device missing: ${devices}`);
  const info = await run(`(async () => {
    window.stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: 'saas-bahu-cam' } }, audio: true });
    window.video = document.createElement('video');
    video.muted = true; video.srcObject = stream; document.body.append(video); await video.play();
    await new Promise(r => setTimeout(r, 1500));
    const t = stream.getVideoTracks()[0];
    return { label: t.label, id: t.getSettings().deviceId, audio: stream.getAudioTracks().length,
      panel: !!document.getElementById('saas-bahu-ui'),
      button: !!document.getElementById('saas-bahu-ui').shadowRoot.querySelector('.corner'), backwards: SaasBahu.settings.flipText };
  })()`);
  assert.deepEqual(info, { label: 'Saas Bahu Cam', id: 'saas-bahu-cam', audio: 1, panel: true, button: false, backwards: true });
  const menu = await run(`(() => { const side = document.getElementById('saas-bahu-ui').shadowRoot.querySelector('aside');
    const press = () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', altKey: true }));
    press(); const open = side.classList.contains('open'); press(); return [open, side.classList.contains('open')]; })()`);
  assert.deepEqual(menu, [true, false]);
  console.log('ok  Meet: virtual camera streams, no button on screen, Option+M opens the sidebar, text written backwards');

  await run(`window.findNow = () => { const c = document.createElement('canvas'); c.width = 320; c.height = 180;
    const x = c.getContext('2d'); x.drawImage(video, 0, 0, 320, 180);
    return SaasBahuFace.find(x.getImageData(0, 0, 320, 180).data, 320, 180); }`);
  const before = await run('findNow()');
  await run(`SaasBahu.trigger('triple')`);
  await sleep(2600);
  const zoomed = await run('findNow()');
  assert.ok(before && zoomed && zoomed.size > before.size * 1.5 && Math.abs(zoomed.x - 0.5) < 0.1,
    `zoom did not land on the face: ${JSON.stringify({ before, zoomed })}`);
  console.log(`ok  triple zoom lands on the face (width ${before.size.toFixed(2)} to ${zoomed.size.toFixed(2)})`);
  await sleep(3600);

  // Contact sheet of every effect, for looking at
  const rates = [];
  for (const name of NAMES) {
    const effect = SB.EFFECTS[name];
    const sheet = await run(`(async () => {
      const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d');
      SaasBahu.trigger('${name}'); const t0 = performance.now();
      let first, last; const count = (_, m) => { first ??= m.presentedFrames; last = m.presentedFrames; video.requestVideoFrameCallback(count); };
      video.requestVideoFrameCallback(count);
      for (let i = 0; i < 16; i++) {
        const at = ${effect.duration} * 1000 * (i + 0.3) / 16;
        await new Promise(r => setTimeout(r, Math.max(0, at - (performance.now() - t0))));
        x.drawImage(video, (i % 4) * 320, Math.floor(i / 4) * 180, 320, 180);
      }
      return { png: c.toDataURL('image/png'), fps: (last - first) / ((performance.now() - t0) / 1000) };
    })()`);
    savePng(`${name}.png`, sheet.png);
    rates.push(`${name} ${sheet.fps.toFixed(0)}`);
    assert.ok(sheet.fps > 12, `${name} too slow: ${sheet.fps.toFixed(1)} frames per second`);
    await sleep(600);
  }
  console.log(`ok  all effects rendered, frames per second: ${rates.join(', ')}`);
  await shot('panel.png');

  const life = await run(`(async () => {
    const t = stream.getVideoTracks()[0]; const copy = t.clone(); t.stop();
    await new Promise(r => setTimeout(r, 400));
    const v = document.createElement('video'); v.muted = true; v.srcObject = new MediaStream([copy]); await v.play();
    await new Promise(r => v.requestVideoFrameCallback(r));
    const alive = copy.readyState; copy.stop(); return { alive, after: copy.readyState };
  })()`);
  assert.deepEqual(life, { alive: 'live', after: 'ended' });
  console.log('ok  clone survives the original stopping, then closes');

  const plain = await run(`navigator.mediaDevices.getUserMedia({ video: true }).then(s => {
    const label = s.getVideoTracks()[0].label; s.getTracks().forEach(t => t.stop()); return label; })`);
  assert.notEqual(plain, 'Saas Bahu Cam');
  console.log('ok  the real camera is untouched when picked');

  // Sound: your clip on the triple zoom, the chimpanzee on the monkey; the rest are silent unless you add a file.
  const sound = await run(`(async () => {
    const rate = 8000, n = rate * 8, data_ = new DataView(new ArrayBuffer(44 + n * 2));
    const tag = (at, s) => [...s].forEach((c, i) => data_.setUint8(at + i, c.charCodeAt(0)));
    tag(0, 'RIFF'); data_.setUint32(4, 36 + n * 2, true); tag(8, 'WAVEfmt '); data_.setUint32(16, 16, true);
    data_.setUint16(20, 1, true); data_.setUint16(22, 1, true); data_.setUint32(24, rate, true); data_.setUint32(28, rate * 2, true);
    data_.setUint16(32, 2, true); data_.setUint16(34, 16, true); tag(36, 'data'); data_.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) data_.setInt16(44 + i * 2, Math.sin(i / 4) * 16000, true);
    const ctx = SaasBahu.audioContext(); await ctx.resume(); await SaasBahu.loadSounds();
    const an = ctx.createAnalyser(); SaasBahu.soundBus.connect(an);
    const data = new Float32Array(an.fftSize);
    const level = async (ms) => { let peak = 0; const end = performance.now() + ms; while (performance.now() < end) {
      await new Promise(r => setTimeout(r, 40)); an.getFloatTimeDomainData(data); for (const v of data) peak = Math.max(peak, Math.abs(v)); } return peak; };
    const quiet = async () => { SaasBahu.stopAll(); await new Promise(r => setTimeout(r, 300)); return level(300); };
    const result = {};
    for (const name of Object.keys(SaasBahu.EFFECTS)) { SaasBahu.trigger(name); result[name] = await level(2500); result['after ' + name] = await quiet(); }
    await SaasBahu.saveSound('thug', new File([data_.buffer], 'mine.wav', { type: 'audio/wav' }));
    result.ownFile = SaasBahu.hasSound('thug'); SaasBahu.trigger('thug'); result.added = await level(1000); await quiet();
    await SaasBahu.removeSound('thug'); result.removed = !SaasBahu.hasSound('thug');
    return result;
  })()`);
  for (const name of NAMES) {
    if (WITH_SOUND.includes(name)) assert.ok(sound[name] > 0.2, `${name} did not play: ${sound[name]}`);
    else assert.ok(sound[name] < 0.01, `${name} should be silent: ${sound[name]}`);
  }
  for (const name of NAMES) assert.ok(sound['after ' + name] < 0.01, `${name} did not stop`);
  assert.ok(sound.ownFile && sound.added > 0.3 && sound.removed);
  console.log('ok  drama clip and chimpanzee play on their effects; the rest are silent until given a file');

  // On a site where the camera was never picked, the mic is left alone.
  await run(`localStorage.removeItem('saasBahuSettings')`);
  await open(`${base}/meet`);
  const mixed = `(async () => { const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    const own = Object.hasOwn(s.getAudioTracks()[0], 'getSettings'); s.getTracks().forEach(t => t.stop()); return own; })()`;
  assert.equal(await run(mixed), false, 'mic rerouted on a site that never used the camera');
  await run(`navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: 'saas-bahu-cam' } } }).then(s => s.getTracks().forEach(t => t.stop()))`);
  console.log('ok  other sites keep the plain mic until Saas Bahu Cam is picked there');
  await open(`${base}/meet`);
  assert.equal(await run(mixed), true, 'mic not rerouted after the camera was picked');
  const mic = await run(`(async () => {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = new AudioContext(); await ctx.resume();
    const an = ctx.createAnalyser(); ctx.createMediaStreamSource(s).connect(an);
    const data = new Float32Array(an.fftSize);
    await SaasBahu.loadSounds();
    SaasBahu.trigger('triple');
    let peak = 0;
    for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 80)); an.getFloatTimeDomainData(data);
      for (const v of data) peak = Math.max(peak, Math.abs(v)); }
    const state = s.getAudioTracks()[0].readyState; s.getTracks().forEach(t => t.stop());
    return { peak, state };
  })()`);
  assert.equal(mic.state, 'live');
  assert.ok(mic.peak > 0.3, `music not in mic mix: ${mic.peak}`);
  console.log(`ok  the drama clip reaches the meeting mic (peak ${mic.peak.toFixed(2)})`);

  assert.deepEqual(errors, [], 'page errors');
  console.log(`\nAll passed. Frames: ${out}`);
} finally {
  socket?.close();
  chrome.kill();
  server.close();
  await new Promise((done) => (chrome.exitCode === null ? chrome.once('exit', done) : done()));
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}

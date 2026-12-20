// Loads the extension into Chromium with a fake camera and snaps.
// Usage: node test/e2e.js <camera.y4m> <screenshot-dir>   (needs playwright installed)
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const [camera, shots] = process.argv.slice(2);
const root = path.join(__dirname, '..');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  const server = spawn(process.execPath, [path.join(root, 'demo/serve.js')], { env: { ...process.env, PORT: '8799' } });
  await new Promise((resolve) => server.stdout.once('data', resolve));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'thanos-'));
  const extension = path.join(root, 'extension');
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    viewport: { width: 1000, height: 700 },
    permissions: ['camera'],
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-video-capture=${camera}`,
    ],
  });
  const logs = [];
  try {
    const page = await context.newPage();
    page.on('console', (message) => logs.push(`${message.type()}: ${message.text()}`));
    page.on('pageerror', (error) => logs.push(`pageerror: ${error.message}`));
    await page.goto('http://localhost:8799/');
    await page.waitForEvent('console', { predicate: (m) => m.text().includes('models ready'), timeout: 40000 });
    await sleep(2500);
    const shot = (name) => page.screenshot({ path: path.join(shots, `${name}.png`) });
    await shot('1-before');
    const info = await page.evaluate(() => {
      const track = document.querySelector('video').srcObject.getVideoTracks()[0];
      return { kind: track.constructor.name, label: track.label, width: track.getSettings().width };
    });
    console.log('track', info);
    assert.equal(info.kind, 'MediaStreamTrackGenerator');
    await page.keyboard.press('Alt+Shift+T');
    await sleep(1100);
    await shot('2-dissolving');
    await sleep(2000);
    await shot('3-gone');
    await page.waitForFunction(() => document.getElementById('status').textContent.startsWith('You left'), null, { timeout: 15000 });
    console.log('left the meeting: ok');

    // Rejoining must show you again.
    await page.reload();
    await sleep(4000);
    await shot('4-rejoined');
    assert.ok(!logs.some((line) => /effect failed|could not|pageerror/i.test(line)), 'unexpected errors');

    const id = await page.evaluate(() => new Promise((resolve) => {
      window.addEventListener('message', (e) => e.data?.base && resolve(new URL(e.data.base).host));
      window.postMessage({ source: 'thanos-page' }, '*');
    }));
    // Popup: choose "stay invisible", then snap away and back again.
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${id}/popup.html`);
    await popup.screenshot({ path: path.join(shots, '5-popup.png') }).catch(() => console.log('popup screenshot skipped'));
    await popup.selectOption('#after', 'stay');
    await popup.close();
    await page.bringToFront();

    const fps = () => page.evaluate(() => new Promise((resolve) => {
      const video = document.querySelector('video');
      let frames = 0;
      const count = () => { frames++; video.requestVideoFrameCallback(count); };
      video.requestVideoFrameCallback(count);
      setTimeout(() => resolve(frames / 2), 2000);
    }));
    console.log('idle fps', await fps());
    await page.keyboard.press('Alt+Shift+T');
    console.log('dissolving fps', await fps());
    await sleep(4000);
    await shot('6-stay-gone');
    assert.ok(await page.evaluate(() => Boolean(document.querySelector('video').srcObject)), 'must not leave');
    await page.keyboard.press('Alt+Shift+T');
    await sleep(2500);
    await shot('7-returned');

    await page.keyboard.press('Alt+Shift+B');
    await sleep(5000);
    assert.ok(!logs.some((line) => /effect failed|could not|pageerror/i.test(line)), 'unexpected errors');
    console.log('stay, return, capture: ok');
  } finally {
    console.log(logs.filter((line) => line.includes('[thanos]') || /error/i.test(line)).join('\n'));
    await context.close();
    server.kill();
    fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch((error) => { console.error(error); process.exit(1); });

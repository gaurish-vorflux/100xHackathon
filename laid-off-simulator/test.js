// Runs the whole show on a fake Meet page in headless Chrome: `node test.js [screenshot-dir]`
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { spawn } = require('child_process');

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const shots = process.argv[2];

const MOCK = `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="require-trusted-types-for 'script'">
<button aria-label="Leave call" style="position:fixed;bottom:20px;left:50%">Leave</button>
<script src="/setup.js"></script><script src="/content.js"></script>`;

const SETUP = `window.__HR_SPEED = 5; window.errors = [];
addEventListener('error', (e) => errors.push(e.message));
addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));
const c = document.createElement('canvas'); c.width = 640; c.height = 480;
const g = c.getContext('2d');
setInterval(() => { g.fillStyle = '#789'; g.fillRect(0,0,640,480); g.font = '200px serif'; g.fillText('🧑', 190, 330); }, 100);
window.opened = [];
navigator.mediaDevices.getUserMedia = async () => { const s = c.captureStream(10); opened.push(s); return s; };`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/content.js') return res.end(fs.readFileSync(path.join(__dirname, 'content.js')));
    if (req.url === '/setup.js') return res.end(SETUP);
    res.setHeader('content-type', 'text/html');
    res.end(MOCK);
  }).listen(0);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-'));
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--autoplay-policy=no-user-gesture-required', '--window-size=1280,800', '--mute-audio', 'about:blank']);

  try {
    const port = await new Promise((resolve, reject) => {
      chrome.stderr.on('data', (d) => { const m = /127\.0\.0\.1:(\d+)/.exec(d); if (m) resolve(m[1]); });
      setTimeout(() => reject(new Error('Chrome did not start')), 15000);
    });
    const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));
    let id = 0;
    const pending = new Map();
    ws.onmessage = (e) => { const m = JSON.parse(e.data); pending.get(m.id)?.(m.result); };
    const send = (method, params) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
    const js = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;

    const HOST = `document.getElementById('helixar-call')`;
    const until = async (expr, what) => {
      for (let i = 0; i < 300; i++) { if (await js(expr)) return; await sleep(100); }
      throw new Error(`timed out: ${what}; errors: ${await js('errors.join()')}`);
    };
    const phase = (name) => until(`${HOST}?.dataset.phase === '${name}'`, name);
    const click = (text) => until(`(() => { const b = [...${HOST}.shadowRoot.querySelectorAll('button')]
      .find((b) => b.textContent.includes('${text}')); b?.click(); return !!b; })()`, `button ${text}`);
    const count = (sel) => js(`${HOST}.shadowRoot.querySelectorAll('${sel}').length`);
    const shot = async (name) => {
      if (shots) fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', {})).data, 'base64'));
    };

    await send('Page.navigate', { url: `http://localhost:${server.address().port}/qzj-ouxx-sbd` });
    await phase('monologue'); // auto-start
    await until(`${HOST}.shadowRoot.querySelector('.words').textContent.includes('da-da-dum')`, 'vibe line');
    assert.strictEqual(await count('video'), 1, 'camera mirrored');
    await shot('1-vibe');

    await phase('choice');
    await click('Negotiate'); // waits for the card
    await phase('negotiating');
    await phase('choice');
    await until(`${HOST}.shadowRoot.querySelector('.card')?.textContent.includes('retain 1%')`, 'lower offer');
    await shot('2-choice');
    await click('Resign');
    await phase('thinking');
    await shot('3-thinking');
    await phase('jail');
    await sleep(350);
    await shot('4-jail');
    await phase('stuck');
    assert.strictEqual(await count('.bar'), 9);
    await until(`${HOST}.shadowRoot.querySelector('.plate').textContent.includes('DAY 3 OF 90')`, 'days pass');
    assert.strictEqual(await count('button'), 0, 'no way out');
    await shot('5-stuck');
    await js(`dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
    await sleep(300);
    assert.strictEqual(await js(`!!${HOST}`), true, 'Esc does nothing once sentenced');
    await js(`window.leave = document.querySelector('button'); leave.remove()`);
    await until(`!${HOST}`, 'leaving the call closes it');
    assert.strictEqual(await js('opened[0].getTracks()[0].readyState'), 'ended', 'camera released');

    // hotkey restarts, Escape closes
    const key = (init) => js(`dispatchEvent(new KeyboardEvent('keydown', ${JSON.stringify(init)}))`);
    await key({ altKey: true, shiftKey: true, code: 'KeyL' });
    await phase('monologue');
    await key({ key: 'Escape' });
    await until(`!${HOST}`, 'escape closes');
    await js('document.body.append(leave)');
    await phase('monologue'); // joining again starts it over
    assert.deepStrictEqual(await js('errors'), []);
    console.log('PASS');
  } finally {
    chrome.kill();
    server.close();
  }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });

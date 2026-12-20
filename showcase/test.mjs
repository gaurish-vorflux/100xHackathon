import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createShowcase } from './server.mjs';

const server = createShowcase();
let origin;
before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
});
after(() => server.close());

test('every stage scene is reachable without setting up another server', async () => {
  const scenes = {
    '/': 'Demo lineup',
    '/kundli/': 'Git Kundli',
    '/showcase/charm.html': 'Limbu',
    '/cancel-karo/index.html?stage': 'FitBro',
    '/railway-calendar/static/index.html?stage': 'Railway Calendar',
    '/showcase/camera.html': 'Saas Bahu Cam',
    '/showcase/layoff.html': 'Helixar',
    '/showcase/camera.html?snap': 'Thanos Snap',
  };
  for (const [path, text] of Object.entries(scenes)) {
    const res = await fetch(origin + path);
    assert.equal(res.status, 200, path);
    const page = await res.text();
    assert.ok(page.includes(text), path);
    for (const [, src] of page.matchAll(/(?:href|src)="([^"#]+)"/g)) {
      if (src.startsWith('data:')) continue;
      const url = new URL(src, res.url);
      assert.equal(url.origin, origin);
      const file = await fetch(url);
      assert.equal(file.status, 200, src);
      await file.body.cancel();
    }
  }
});

test('Kundli config delegates to the original API and optional auth stays off by default', async () => {
  const config = await fetch(origin + '/api/config');
  assert.deepEqual(await config.json(), { oauth: false, proxy: false });
  assert.equal((await fetch(origin + '/api/github/users/test')).status, 404);
});

test('the demo only serves public assets, including local model and font formats', async () => {
  for (const file of [
    '/showcase/server.mjs',
    '/git-kundli/.env',
    '/.git/config',
    '/kundli/%2e%2e%2fserver.js',
    '/railway-calendar/server.py',
  ]) {
    assert.equal((await fetch(origin + file)).status, 404, file);
  }
  for (const [file, mime] of [
    ['/kundli/assets/sky.webp', 'image/webp'],
    ['/kundli/assets/dm-sans.woff2', 'font/woff2'],
    ['/cancel-karo/bunty.webp', 'image/webp'],
    ['/thanos-snap/extension/vendor/vision_wasm_internal.wasm', 'application/wasm'],
    ['/thanos-snap/extension/models/hand_landmarker.task', 'application/octet-stream'],
  ]) {
    const fileResponse = await fetch(origin + file);
    assert.equal(fileResponse.headers.get('content-type')?.split(';')[0], mime);
    await fileResponse.body.cancel();
  }
});

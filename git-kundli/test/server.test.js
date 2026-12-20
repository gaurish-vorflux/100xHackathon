import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { createApp } from '../server.js';

async function withServer(options, run) {
  const server = createApp(options);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}`, server.address().port);
  } finally {
    server.close();
  }
}

// fetch() normalises "..", so send the raw path by hand.
const rawStatus = (port, path) => new Promise((resolve, reject) => {
  request({ host: '127.0.0.1', port, path }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject).end();
});

test('serves the app and nothing outside public/', () => withServer({}, async (base, port) => {
  const page = await fetch(base);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Git Kundli/);
  assert.equal((await fetch(`${base}/js/app.js`)).headers.get('content-type'), 'text/javascript; charset=utf-8');
  for (const path of ['/../server.js', '/%2e%2e/server.js', '/%2e%2e%2fserver.js', '/..%2f.env', '/nope']) {
    assert.equal(await rawStatus(port, path), 404, path);
  }
}));

test('device flow relays with the right scope and requires JSON', async () => {
  const sent = [];
  const fetchImpl = async (url, options) => {
    sent.push({ url, body: JSON.parse(options.body) });
    return new Response(JSON.stringify({ user_code: 'AB-12' }), { status: 200 });
  };
  await withServer({ clientId: 'cid', fetchImpl }, async (base) => {
    const post = (path, body, type = 'application/json') => fetch(base + path, { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify(body) });
    assert.equal((await post('/api/device/code', { includePrivate: false })).status, 200);
    assert.equal((await post('/api/device/code', { includePrivate: true })).status, 200);
    assert.equal((await post('/api/device/token', { deviceCode: 'd' })).status, 200);
    assert.equal((await post('/api/device/code', {}, 'text/plain')).status, 415);
  });
  assert.deepEqual(sent.map((s) => s.body.scope), ['read:user', 'repo read:user', undefined]);
  assert.equal(sent[2].body.device_code, 'd');
});

test('without a client ID, connect is reported as off', () => withServer({}, async (base) => {
  assert.deepEqual(await (await fetch(`${base}/api/config`)).json(), { oauth: false, proxy: false });
}));

test('server token proxy serves only public lookups to this machine', async () => {
  const sent = [];
  const fetchImpl = async (url, options) => {
    sent.push({ url: new URL(url), auth: options.headers.Authorization });
    const body = url.includes('/repos') ? [{ private: true }, { private: false }] : url.includes('/search/') ? { total_count: 0, items: [] } : { login: 'me', total_private_repos: 9 };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'x-ratelimit-remaining': '4999' } });
  };
  await withServer({ token: 'secret', fetchImpl }, async (base, port) => {
    assert.equal((await (await fetch(`${base}/api/config`)).json()).proxy, true);

    const user = await fetch(`${base}/api/github/users/me`);
    assert.equal(user.headers.get('x-ratelimit-remaining'), '4999');
    assert.deepEqual(await user.json(), { login: 'me' });
    assert.deepEqual(await (await fetch(`${base}/api/github/users/me/repos?per_page=100`)).json(), [{ private: false }]);

    await fetch(`${base}/api/github/search/commits?q=${encodeURIComponent('author:me is:private -is:public')}`);
    assert.equal(sent.at(-1).url.searchParams.get('q'), 'author:me is:public');
    assert.equal(sent.at(-1).auth, 'Bearer secret');

    const before = sent.length;
    for (const path of ['/user', '/user/repos', '/repos/me/x', '/users/me/emails', '/search/code?q=a']) {
      assert.equal(await rawStatus(port, `/api/github${path}`), 404, path);
    }
    const foreign = await new Promise((resolve, reject) => {
      request({ host: '127.0.0.1', port, path: '/api/github/users/me', headers: { Host: 'evil.example' } }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject).end();
    });
    assert.equal(foreign, 403);
    assert.equal(sent.length, before);
  });
});

test('without a server token the proxy is off', () => withServer({}, async (base) => {
  assert.equal((await fetch(`${base}/api/github/users/me`)).status, 404);
}));

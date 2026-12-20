// Serves public/ and relays the two GitHub device-flow calls, which browsers
// cannot make directly because github.com sends no CORS headers for them.
// With GITHUB_TOKEN set it also relays public lookups, for a higher rate limit.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PUBLIC = join(ROOT, 'public');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.woff2': 'font/woff2', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.js': 'text/javascript' };

// The only lookups the server's token may be used for.
const LOOKUPS = [/^\/users\/[a-z\d-]+$/i, /^\/users\/[a-z\d-]+\/repos$/i, /^\/users\/[a-z\d-]+\/following\/[a-z\d-]+$/i, /^\/search\/commits$/];
const USER_FIELDS = ['login', 'type', 'name', 'avatar_url', 'created_at', 'followers', 'following'];

/** Strips anything the token's owner can see that the public cannot. */
function publicOnly(path, body) {
  if (path.endsWith('/repos')) return body.filter((repo) => !repo.private);
  if (/^\/users\/[^/]+$/.test(path)) return Object.fromEntries(USER_FIELDS.filter((f) => f in body).map((f) => [f, body[f]]));
  return body;
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 4096) throw new Error('Request too large');
  }
  return JSON.parse(raw);
}

export function createApp({ clientId, token, fetchImpl = fetch } = {}) {
  async function lookup(req, res) {
    // Refuse other host names, so a web page cannot reach this through DNS rebinding.
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '')) return sendJson(res, 403, { error: 'Forbidden' });
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname.slice('/api/github'.length);
    if (!token || req.method !== 'GET' || !LOOKUPS.some((pattern) => pattern.test(path))) return sendJson(res, 404, { error: 'Not found' });
    if (path === '/search/commits') {
      const terms = (url.searchParams.get('q') ?? '').split(/\s+/).filter((t) => t && !/^-?is:/i.test(t));
      url.searchParams.set('q', [...terms, 'is:public'].join(' '));
    }
    const reply = await fetchImpl(`https://api.github.com${path}${url.search}`, {
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'User-Agent': 'git-kundli' },
    });
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    for (const name of ['x-ratelimit-remaining', 'x-ratelimit-reset', 'retry-after']) {
      if (reply.headers.has(name)) headers[name] = reply.headers.get(name);
    }
    if (reply.status === 204) return res.writeHead(204, headers).end();
    const body = await reply.json();
    res.writeHead(reply.status, headers);
    return res.end(JSON.stringify(reply.ok ? publicOnly(path, body) : body));
  }

  async function github(url, params) {
    const reply = await fetchImpl(url, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId, ...params }),
    });
    return { ok: reply.ok, status: reply.status, body: await reply.json() };
  }

  async function api(req, res, path) {
    if (path === '/api/config' && req.method === 'GET') return sendJson(res, 200, { oauth: Boolean(clientId), proxy: Boolean(token) });
    if (req.method !== 'POST') return sendJson(res, 404, { error: 'Not found' });
    // A JSON content type forces a CORS preflight, so other sites cannot call these.
    if (!req.headers['content-type']?.startsWith('application/json')) return sendJson(res, 415, { error: 'Expected JSON' });
    if (!clientId) return sendJson(res, 503, { error: 'GITHUB_CLIENT_ID is not set' });

    const body = await readJson(req);
    if (path === '/api/device/code') {
      const reply = await github('https://github.com/login/device/code', { scope: body.includePrivate ? 'repo read:user' : 'read:user' });
      return sendJson(res, reply.ok && !reply.body.error ? 200 : 502, reply.body);
    }
    if (path === '/api/device/token') {
      const reply = await github('https://github.com/login/oauth/access_token', {
        device_code: String(body.deviceCode),
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      });
      return sendJson(res, reply.ok ? 200 : 502, reply.body);
    }
    return sendJson(res, 404, { error: 'Not found' });
  }

  return createServer(async (req, res) => {
    try {
      if (req.url.startsWith('/api/github/')) return await lookup(req, res);
      const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (path.startsWith('/api/')) return await api(req, res, path);

      const file = resolve(PUBLIC, `.${path === '/' ? '/index.html' : path}`);
      if (!file.startsWith(PUBLIC + sep)) return sendJson(res, 404, { error: 'Not found' });
      const data = await readFile(file).catch(() => null);
      if (data === null) return sendJson(res, 404, { error: 'Not found' });
      res.writeHead(200, { 'Content-Type': `${TYPES[extname(file)] ?? 'application/octet-stream'}; charset=utf-8`, 'Cache-Control': 'no-store' });
      res.end(data);
    } catch {
      if (!res.headersSent) sendJson(res, 400, { error: 'Bad request' });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (existsSync(join(ROOT, '.env'))) process.loadEnvFile(join(ROOT, '.env'));
  const port = Number(process.env.PORT) || 3000;
  const clientId = process.env.GITHUB_CLIENT_ID;
  createApp({ clientId, token: process.env.GITHUB_TOKEN }).listen(port, '127.0.0.1', () => {
    console.log(`Git Kundli on http://localhost:${port}`);
    console.log(process.env.GITHUB_TOKEN ? 'Lookups use GITHUB_TOKEN (public data only, 5,000 an hour).' : 'No GITHUB_TOKEN: lookups are limited to 60 an hour.');
    if (!clientId) console.log('"Connect with GitHub" is off: set GITHUB_CLIENT_ID (see README.md).');
  });
}

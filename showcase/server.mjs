import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../git-kundli/server.js';

const base = new URL('../', import.meta.url);
const files = [
  'showcase/index.html',
  'showcase/stage.css',
  'showcase/stage.js',
  'showcase/guest.webp',
  'showcase/camera.html',
  'showcase/camera.js',
  'showcase/camera.css',
  'showcase/layoff.html',
  'showcase/charm.html',
  'showcase/train.js',
  'cancel-karo/index.html',
  'cancel-karo/bunty.webp',
  'showcase/room.webp',
  'railway-calendar/static/index.html',
  'laid-off-simulator/content.js',
  'limbu-mirchi/content.js',
  'limbu-mirchi/limbu-mirchi.svg',
  ...['drama', 'facedata', 'face', 'effects', 'engine'].map((name) => 'saas-bahu-cam/extension/' + name + '.js'),
  ...[
    'vendor/vision_wasm_internal.js',
    'vendor/vision_bundle.js',
    'vendor/vision_wasm_internal.wasm',
    'models/hand_landmarker.task',
    'models/selfie_segmenter.tflite',
    'src/gesture.js',
    'src/effect.js',
    'src/sites.js',
    'src/inject.js',
  ].map((file) => 'thanos-snap/extension/' + file),
];
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
};

export function createShowcase(options = {}) {
  const kundli = createApp(options);
  return createServer(async (req, res) => {
    const path = req.url.split('?')[0];
    if (path.startsWith('/kundli/') || path.startsWith('/api/')) {
      if (path.startsWith('/kundli/')) req.url = req.url.slice('/kundli'.length);
      return kundli.emit('request', req, res);
    }
    const file = path === '/' ? 'showcase/index.html' : path.slice(1);
    if (!files.includes(file) || req.method !== 'GET') return res.writeHead(404).end();
    try {
      const bytes = await readFile(new URL(file, base));
      res.writeHead(200, {
        'Content-Type': types[extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = fileURLToPath(new URL('git-kundli/.env', base));
  if (existsSync(env)) process.loadEnvFile(env);
  const port = Number(process.env.PORT) || 3100;
  const server = createShowcase({ clientId: process.env.GITHUB_CLIENT_ID, token: process.env.GITHUB_TOKEN });
  server.listen(port, '127.0.0.1', () => console.log('100x Hackathon running at http://127.0.0.1:' + port));
}

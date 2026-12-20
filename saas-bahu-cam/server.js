// Tiny static server for the web studio. Listens on this computer only.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 4321;
const FILES = {
  '/': ['index.html', 'text/html'],
  '/index.html': ['index.html', 'text/html'],
  '/extension/drama.js': ['extension/drama.js', 'text/javascript'],
  '/extension/facedata.js': ['extension/facedata.js', 'text/javascript'],
  '/extension/face.js': ['extension/face.js', 'text/javascript'],
  '/extension/effects.js': ['extension/effects.js', 'text/javascript'],
  '/extension/engine.js': ['extension/engine.js', 'text/javascript'],
  '/extension/ui.js': ['extension/ui.js', 'text/javascript'],
};

http
  .createServer((req, res) => {
    const entry = FILES[req.url.split('?')[0]];
    if (!entry) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': `${entry[1]}; charset=utf-8`, 'Cache-Control': 'no-store' });
    fs.createReadStream(path.join(__dirname, entry[0])).pipe(res);
  })
  .listen(PORT, '127.0.0.1', () => console.log(`Saas Bahu Cam: http://localhost:${PORT}`));

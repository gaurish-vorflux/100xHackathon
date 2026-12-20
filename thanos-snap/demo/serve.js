// Serves the practice room with the same kind of security policy Google Meet uses.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const files = { '/': ['index.html', 'text/html'], '/demo.js': ['demo.js', 'text/javascript'] };

const server = http.createServer((request, response) => {
  const file = files[request.url];
  if (!file) return response.writeHead(404).end();
  response.writeHead(200, {
    'content-type': `${file[1]}; charset=utf-8`,
    'content-security-policy': "script-src 'self' 'unsafe-eval'; require-trusted-types-for 'script'",
  });
  response.end(fs.readFileSync(path.join(__dirname, file[0])));
});

server.listen(Number(process.env.PORT || 8765), '127.0.0.1', () => {
  console.log(`Practice room: http://localhost:${server.address().port}`);
});

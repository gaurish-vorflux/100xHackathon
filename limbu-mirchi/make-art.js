// Draws limbu-mirchi.svg. Run: node make-art.js
const fs = require('node:fs');

const chilli = (y, i) => {
  const dir = i % 2 ? -1 : 1;
  const tilt = [-9, 7, -5, 10, -8, 6, -4][i];
  return `<g transform="translate(70 ${y}) rotate(${tilt}) scale(${dir} 1)">
    <path d="M-26 -5 C-6 -10 22 -7 46 9 C50 13 45 15 41 12 C20 9 -8 11 -26 5 Z" fill="url(#mirchi)" stroke="#1f5a14" stroke-width="1"/>
    <path d="M-25 -5 C-32 -4 -32 4 -25 5 M-30 0 C-36 0 -39 -3 -40 -9" fill="none" stroke="#5c7a1f" stroke-width="3" stroke-linecap="round"/>
    <path d="M-18 -3 C-2 -5 14 -3 28 3" fill="none" stroke="#b6ee8a" stroke-width="1.5" stroke-linecap="round" opacity=".7"/>
  </g>`;
};

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 330" width="140" height="330">
  <title>Limbu mirchi</title>
  <style>
    .swing { transform-origin: 70px 4px; animation: swing 3.2s ease-in-out infinite alternate; }
    @keyframes swing { from { transform: rotate(-4deg); } to { transform: rotate(4deg); } }
    @media (prefers-reduced-motion: reduce) { .swing { animation: none; } }
  </style>
  <defs>
    <linearGradient id="mirchi" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#6fcf3f"/><stop offset="1" stop-color="#2c7d1d"/>
    </linearGradient>
    <radialGradient id="limbu" cx=".38" cy=".32" r=".75">
      <stop offset="0" stop-color="#fff7a8"/><stop offset=".55" stop-color="#f6d92b"/><stop offset="1" stop-color="#c99a0b"/>
    </radialGradient>
  </defs>
  <g class="swing">
    <circle cx="70" cy="9" r="6" fill="none" stroke="#c0392b" stroke-width="2.5"/>
    <path d="M70 15 V298" stroke="#c0392b" stroke-width="2.5"/>
    ${[62, 82, 102, 122, 142, 162, 182].map(chilli).join('\n    ')}
    <path d="M70 198 C92 198 102 214 102 229 C102 247 88 260 70 262 C52 260 38 247 38 229 C38 214 48 198 70 198 Z" fill="url(#limbu)" stroke="#a87f08" stroke-width="1"/>
    <path d="M66 262 q4 7 8 0 M67 198 q3 -6 6 0" fill="#8a9a1c"/>
    <g fill="#b38a0a" opacity=".5"><circle cx="55" cy="230" r="1.2"/><circle cx="62" cy="247" r="1.2"/><circle cx="84" cy="220" r="1.2"/><circle cx="88" cy="240" r="1.2"/><circle cx="74" cy="252" r="1.2"/></g>
    <path d="M60 280 l8 -9 12 3 3 11 -9 8 -12 -3 Z" fill="#222" stroke="#666" stroke-width="1"/>
    <path d="M70 296 l-7 22 M70 296 l0 26 M70 296 l7 22" stroke="#c0392b" stroke-width="2" stroke-linecap="round"/>
  </g>
</svg>
`;

fs.writeFileSync(__dirname + '/limbu-mirchi.svg', svg);

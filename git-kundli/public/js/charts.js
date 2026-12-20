// Small hand-rolled SVG/HTML charts. Every text value that comes from GitHub is escaped.

import { DAYS, MAX_GUNAS } from './engine.js';

export const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const pct = (n) => `${Math.round(n * 100)}%`;
const hourLabel = (h) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
const compact = (n) => (n === null ? '—' : new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n));
const age = (s) => (s.years === null ? '—' : `${s.years.toFixed(1)}${s.ageEstimated ? '+' : ''}`);

export function scoreRing(total) {
  const radius = 88;
  const length = 2 * Math.PI * radius;
  return `<svg class="ring" viewBox="0 0 200 200" role="img" aria-label="${total} of ${MAX_GUNAS} gunas match">
    <circle cx="100" cy="100" r="${radius}" class="ring-track"/>
    <circle cx="100" cy="100" r="${radius}" class="ring-fill" transform="rotate(-90 100 100)"
      stroke-dasharray="${length}" stroke-dashoffset="${length * (1 - total / MAX_GUNAS)}" style="--length:${length}"/>
    ${Array.from({ length: MAX_GUNAS }, (_, i) => `<path d="M100 1v${i%3 ? 5 : 8}" stroke="currentColor" transform="rotate(${10*i} 100 100)"/>`).join('')}
    <text x="100" y="106" class="ring-score">${total}</text>
    <text x="100" y="136" class="ring-sub">of ${MAX_GUNAS} gunas</text>
  </svg>`;
}

/** North Indian style birth chart: a square, its diagonals and an inner diamond. */
export function kundliChart(s, side) {
  const houses = [
    [200, 92, 'Gana', s.gana ?? '—'],
    [100, 34, 'Stars', compact(s.stars)],
    [38, 100, 'Followers', compact(s.followers)],
    [100, 196, 'Public', s.publicRepos],
    [38, 300, 'Private', s.privateRepos ?? 'hidden'],
    [100, 362, 'Forks', s.forkedRepos],
    [200, 292, 'Language', s.primaryLanguage === 'Jupyter Notebook' ? 'Jupyter' : s.primaryLanguage ?? '—'],
    [300, 362, 'Peak hour', s.peakHour === null ? '—' : hourLabel(s.peakHour)],
    [362, 300, 'Years', age(s)],
    [300, 196, 'Commits', compact(s.totalCommits)],
    [362, 100, 'Following', compact(s.following)],
    [300, 34, 'Weekend', s.sampledCommits ? pct(s.weekendShare) : '—'],
  ];
  const cells = houses.map(([x, y, label, value], i) => `
    <text x="${x}" y="${y}" class="house-label">${label}</text>
    <text x="${x}" y="${y + 19}" class="house-value">${esc(value)}</text>
    <title>House ${i + 1}: ${label} ${esc(value)}</title>`).map((c) => `<g>${c}</g>`).join('');
  return `<svg class="kundli side-${side}" viewBox="-2 -2 404 404" role="img" aria-label="Kundli chart of ${esc(s.login)}">
    <path d="M0 0H400V400H0Z M0 0L400 400 M400 0L0 400 M200 0L400 200L200 400L0 200Z" class="kundli-lines"/>
    ${cells}
  </svg>`;
}

export function kootaRows(kootas) {
  return kootas.map(k => `
    <li class="koota"><details>
      <summary><strong>${k.name}</strong><span>${k.meaning}</span>
        <span class="meter" style="--cells:${k.max}"><i style="width:${k.score/k.max*100}%"></i></span>
        <b>${k.score} / ${k.max}</b></summary>
      <div class="koota-values"><span class="dot-a">${esc(k.aValue)}</span><span class="dot-b">${esc(k.bValue)}</span></div>
      <p>${k.note}</p>
    </details></li>`).join('');
}

const W = 720;
const H = 240;
const PAD = { left: 40, right: 12, top: 12, bottom: 28 };
const plotW = W - PAD.left - PAD.right;
const plotH = H - PAD.top - PAD.bottom;

function yAxis(max) {
  return [0, 0.5, 1].map((t) => {
    const y = PAD.top + plotH * (1 - t);
    return `<line x1="${PAD.left}" x2="${W - PAD.right}" y1="${y}" y2="${y}" class="grid"/>
      <text x="${PAD.left - 6}" y="${y + 4}" class="tick" text-anchor="end">${pct(max * t)}</text>`;
  }).join('');
}

const niceMax = (values) => Math.max(0.1, Math.ceil(Math.max(...values) * 20) / 20);

/** Share of commits by hour, both people on one axis. */
export function hourChart(a, b) {
  const max = niceMax([...a.hourShare, ...b.hourShare]);
  const x = (h) => PAD.left + (plotW * h) / 23;
  const y = (v) => PAD.top + plotH * (1 - v / max);
  const line = (s) => s.hourShare.map((v, h) => `${h ? 'L' : 'M'}${x(h).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const ticks = [0, 4, 8, 12, 16, 20].map((h) => `<text x="${x(h)}" y="${H - 8}" class="tick" text-anchor="middle">${hourLabel(h)}</text>`).join('');
  const hits = a.hourShare.map((v, h) => `<rect x="${x(h) - plotW / 46}" y="${PAD.top}" width="${plotW / 23}" height="${plotH}" class="hit" tabindex="0"
    data-x="${x(h)}" data-tip="${esc(`${hourLabel(h)}\n${a.login}: ${pct(v)}\n${b.login}: ${pct(b.hourShare[h])}`)}"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Commits by hour of day">
    ${yAxis(max)}${ticks}
    <line class="crosshair" y1="${PAD.top}" y2="${PAD.top + plotH}" x1="0" x2="0"/>
    <path d="${line(a)}" class="line stroke-a"/><path d="${line(b)}" class="line stroke-b"/>
    ${hits}
  </svg>`;
}

export function dayChart(a, b) {
  const max = niceMax([...a.dayShare, ...b.dayShare]);
  const slot = plotW / 7;
  const bar = (v, x, cls) => {
    const h = (v / max) * plotH;
    const r = Math.min(4, h);
    const base = PAD.top + plotH;
    return `<path class="${cls}" d="M${x} ${base}v${-(h - r)}q0 ${-r} ${r} ${-r}h${22 - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/>`;
  };
  const groups = DAYS.map((day, i) => {
    const mid = PAD.left + slot * (i + 0.5);
    return `${bar(a.dayShare[i], mid - 23, 'fill-a')}${bar(b.dayShare[i], mid + 1, 'fill-b')}
      <text x="${mid}" y="${H - 8}" class="tick" text-anchor="middle">${day}</text>
      <rect x="${mid - slot / 2}" y="${PAD.top}" width="${slot}" height="${plotH}" class="hit" tabindex="0"
        data-tip="${esc(`${day}\n${a.login}: ${pct(a.dayShare[i])}\n${b.login}: ${pct(b.dayShare[i])}`)}"/>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Commits by day of week">${yAxis(max)}${groups}</svg>`;
}

export function languageBars(a, b) {
  const share = (s, name) => s.languages.find((l) => l.name === name)?.share ?? 0;
  const names = [...new Set([...a.languages, ...b.languages].map((l) => l.name))]
    .sort((m, n) => share(a, n) + share(b, n) - share(a, m) - share(b, m))
    .slice(0, 6);
  if (!names.length) return '<p class="muted">No languages found in either set of repos.</p>';
  const row = (value, side, login) => `<div class="lang-bar" title="${esc(login)}: ${pct(value)}"><i class="bg-${side}" style="width:${value * 100}%"></i><em>${pct(value)}</em></div>`;
  return names.map((name) => `<div class="lang"><span>${esc(name)}</span><div>${row(share(a, name), 'a', a.login)}${row(share(b, name), 'b', b.login)}</div></div>`).join('');
}

export function statsTable(a, b) {
  const rows = [
    ['Public repos', (s) => s.publicRepos],
    ['Private repos', (s) => s.privateRepos ?? 'Hidden (not connected)'],
    ['Original repos', (s) => s.ownRepos],
    ['Forked repos', (s) => s.forkedRepos],
    ['Stars earned', (s) => s.stars],
    ['Followers / following', (s) => `${s.followers ?? '—'} / ${s.following ?? '—'}`],
    ['Commits in own repos', (s) => s.totalCommits.toLocaleString('en')],
    ['Commits sampled for timing', (s) => s.sampledCommits],
    ['Peak commit hour', (s) => (s.peakHour === null ? '—' : hourLabel(s.peakHour))],
    ['Morning commits (5 AM to 12 PM)', (s) => pct(s.morningShare)],
    ['Night commits (9 PM to 5 AM)', (s) => pct(s.nightShare)],
    ['Weekend commits', (s) => pct(s.weekendShare)],
    ['Conventional commit messages', (s) => pct(s.conventionalShare)],
    ['Years on GitHub', age],
  ];
  return `<table><thead><tr><th>Parameter</th><th class="dot-a">${esc(a.login)}</th><th class="dot-b">${esc(b.login)}</th></tr></thead>
    <tbody>${rows.map(([label, get]) => `<tr><th>${label}</th><td>${esc(get(a))}</td><td>${esc(get(b))}</td></tr>`).join('')}</tbody></table>`;
}

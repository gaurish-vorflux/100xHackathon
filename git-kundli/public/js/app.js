import { match } from './engine.js';
import {
  checkFollow,
  createClient,
  fetchProfile,
  fetchProfileBySearch,
  fetchViewer,
  normalizeLogin,
} from './github.js';
import {
  dayChart,
  esc,
  hourChart,
  kootaRows,
  kundliChart,
  languageBars,
  scoreRing,
  statsTable,
} from './charts.js';
import { DEMO } from './demo.js';
import { cached } from './cache.js';
import { SNAPSHOT_LOGINS, snapshotFor } from './snapshot.js';

const $ = (selector, root = document) => root.querySelector(selector);
const sides = ['a', 'b'];
const people = { a: { token: null, viewer: null }, b: { token: null, viewer: null } };
let oauthReady = false;
let serverToken = false;
let countdown = null;
let cancelDevice = null;

function card(side) {
  return $(`[data-side="${side}"]`);
}

function setStatus(message, isError = false) {
  clearInterval(countdown);
  const status = $('#status');
  status.textContent = message;
  status.classList.toggle('error', isError);
}

function renderCard(side) {
  const root = card(side);
  const { viewer } = people[side];
  $('.signed-out', root).hidden = Boolean(viewer);
  $('.signed-in', root).hidden = !viewer;
  if (!viewer) return preview(side);
  $('.signed-in img', root).src = viewer.avatarUrl;
  $('.signed-in strong', root).textContent = `@${viewer.login}`;
  $('.signed-in small', root).textContent = viewer.seesPrivate
    ? 'Connected, private repos included'
    : 'Connected, public data only';
}

async function useToken(side, token, signal) {
  const viewer = await fetchViewer(createClient({ token }));
  if (signal?.aborted) return;
  people[side] = { token, viewer };
  renderCard(side);
  setStatus(`Developer ${sides.indexOf(side) + 1} connected as @${viewer.login}.`);
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error_description || data.error || `Request failed (${res.status}).`);
  return data;
}

// GitHub device flow: each person types a code on github.com, on any device,
// so two people can connect two accounts from one screen.
async function connect(side, signal) {
  if (!oauthReady) {
    $('#setup').showModal();
    return;
  }
  cancelDevice?.();
  const start = await postJson('/api/device/code', { includePrivate: $('.private').checked });
  if (signal.aborted) return;
  $('#account').close();
  const dialog = $('#device');
  $('#device-code').textContent = start.user_code;
  $('#device-link').href = start.verification_uri;
  $('#device-who').textContent = `Developer ${sides.indexOf(side) + 1}`;
  dialog.showModal();

  let cancelled = false;
  cancelDevice = () => {
    cancelled = true;
    dialog.close();
  };
  dialog.onclose = () => {
    cancelled = true;
  };

  let wait = start.interval || 5;
  const deadline = Date.now() + start.expires_in * 1000;
  while (!cancelled && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    if (cancelled) return;
    const reply = await postJson('/api/device/token', { deviceCode: start.device_code });
    if (cancelled) return;
    if (reply.access_token) {
      dialog.close();
      await useToken(side, reply.access_token);
      return;
    }
    if (reply.error === 'slow_down') wait = reply.interval || wait + 5;
    else if (reply.error !== 'authorization_pending') {
      dialog.close();
      throw new Error(reply.error_description || reply.error || 'GitHub did not authorise the connection.');
    }
  }
  if (!cancelled) {
    dialog.close();
    throw new Error('The code expired. Press Connect again.');
  }
}

/** Best source for public lookups: a connected person's token, then the server's, then none. */
function publicClient() {
  const token = people.a.token ?? people.b.token;
  if (token) return createClient({ token });
  return createClient(serverToken ? { base: '/api/github' } : {});
}

async function loadPerson(side, login) {
  const { token, viewer } = people[side];
  if (viewer) {
    const get = createClient({ token });
    return { profile: await fetchProfile(get, login, { viewer }), get };
  }
  const get = publicClient();
  try {
    return { profile: await cached(localStorage, `profile:${login}`, () => fetchProfile(get, login)), get };
  } catch (error) {
    if (!error.resetAt) throw error;
    // Hourly limit used up: read what public search still allows. Saved apart,
    // so the full profile is fetched again once the limit resets.
    return { profile: await cached(localStorage, `basic:${login}`, () => fetchProfileBySearch(get, login)), get };
  }
}

async function follows(from, to) {
  try {
    return await cached(localStorage, `follow:${from.profile.login}>${to.profile.login}`, () =>
      checkFollow(from.get, from.profile.login, to.profile.login),
    );
  } catch (error) {
    if (error.resetAt) return null; // unknown: the koota gets half points
    throw error;
  }
}

function showRateLimit(error) {
  const tick = () => {
    const left = Math.ceil((error.resetAt - Date.now()) / 1000);
    if (left <= 0) {
      clearInterval(countdown);
      $('#status').textContent = 'Limit has reset. Press Match Kundli again.';
      $('#status').classList.remove('error');
      return;
    }
    $('#status').textContent =
      `${error.message} Ready in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}. Try a sample match meanwhile.`;
  };
  setStatus('', true);
  countdown = setInterval(tick, 1000);
  tick();
}

function initTooltip() {
  const tip = $('#tooltip');
  const show = (event) => {
    const target = event.target.closest?.('[data-tip]');
    const svg = target?.ownerSVGElement;
    document.querySelectorAll('.crosshair').forEach((line) => line.classList.remove('on'));
    tip.hidden = !target;
    if (!target) return;
    tip.textContent = target.dataset.tip;
    const box = target.getBoundingClientRect();
    const x = event.clientX ?? box.x + box.width / 2;
    const y = event.clientY ?? box.y + box.height / 2;
    tip.style.left = `${Math.min(x + 14, window.innerWidth - tip.offsetWidth - 8)}px`;
    tip.style.top = `${Math.min(y + 14, window.innerHeight - tip.offsetHeight - 8)}px`;
    const crosshair = $('.crosshair', svg);
    if (crosshair && target.dataset.x) {
      crosshair.setAttribute('x1', target.dataset.x);
      crosshair.setAttribute('x2', target.dataset.x);
      crosshair.classList.add('on');
    }
  };
  document.addEventListener('pointermove', show);
  document.addEventListener('focusin', show);
  document.addEventListener(
    'scroll',
    () => {
      tip.hidden = true;
    },
    { passive: true },
  );
}

const savedPair = snapshotFor(...SNAPSHOT_LOGINS).profiles;
let accountRequest, activeSide, pending;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function preview(side) {
  const root = card(side);
  const value = $('.username', root).value.trim().replace(/^@/, '').toLowerCase();
  const known = Object.values(savedPair).find((profile) => profile.login.toLowerCase() === value);
  if (known) $('.portrait', root).src = known.avatarUrl;
  $('.portrait', root).hidden = !known;
  $('.fallback', root).toggleAttribute('hidden', !!known);
}

function setupAccounts() {
  for (const [i, side] of sides.entries()) {
    const root = card(side);
    const input = $('.username', root);
    input.value = SNAPSHOT_LOGINS[i];
    input.oninput = () => {
      preview(side);
      setStatus('');
    };
    $('.edit', root).onclick = () => {
      input.focus();
      input.select();
    };
    $('.access', root).onclick = () => {
      activeSide = side;
      accountRequest = new AbortController();
      $('#who').textContent = i + 1;
      $('#token-error').textContent = '';
      $('.private').checked = false;
      $('#account').showModal();
    };
    $('.disconnect', root).onclick = () => {
      people[side] = { token: null, viewer: null };
      renderCard(side);
      setStatus('');
      input.focus();
    };
    renderCard(side);
  }
  $('#account').onclose = () => {
    accountRequest.abort();
    $('.token').value = '';
  };
  const authorize = async (oauth) => {
    const { signal } = accountRequest;
    const buttons = [$('.connect'), $('#token-form button')];
    buttons.forEach((b) => (b.disabled = true));
    $('#token-error').textContent = '';
    try {
      if (oauth) await connect(activeSide, signal);
      else {
        await useToken(activeSide, $('.token').value.trim(), signal);
        if (!signal.aborted) $('#account').close();
      }
    } catch (error) {
      if ($('#device').open) $('#device').close();
      if (!signal.aborted && $('#account').open) $('#token-error').textContent = error.message;
      else setStatus(error.message, true);
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  };
  $('.connect').onclick = () => authorize(true);
  $('#token-form').onsubmit = (e) => {
    e.preventDefault();
    authorize(false);
  };
  $('#origin').textContent = location.origin;
  fetch('/api/config')
    .then((r) => r.json())
    .then((c) => {
      oauthReady = c.oauth;
      serverToken = c.proxy;
    })
    .catch(() => {});
}

function screen(id) {
  for (const key of ['form', 'reading', 'result']) $('#' + key).hidden = key !== id;
  document.body.classList.toggle('report', id === 'result');
  window.scrollTo(0, 0);
}

function selectPage(id) {
  document.querySelectorAll('[data-page]').forEach((button) => {
    const active = button.dataset.page === id;
    button.setAttribute('aria-pressed', active);
    $('#' + button.dataset.page).hidden = !active;
  });
  $('#tooltip').hidden = true;
  window.scrollTo(0, 0);
}

function render(profiles, follows, source) {
  const result = match(profiles.a, profiles.b, follows);
  const { a, b, total, verdict, doshas, kootas } = result;
  const face = (profile, side) => `
    <figure class="face side-${side}">
      <div class="avatar">${esc(profile.name[0])}${profile.avatarUrl ? `<img src="${esc(profile.avatarUrl)}" alt="">` : ''}</div>
      <figcaption><strong>${esc(profile.name.replace(' (sample)', ''))}</strong>@${esc(profile.login)}</figcaption>
    </figure>`;
  $('#hero').innerHTML = face(profiles.a, 'a') + scoreRing(total) + face(profiles.b, 'b');
  $('#hero')
    .querySelectorAll('img')
    .forEach((img) => (img.onerror = () => img.remove()));
  $('#title').textContent = verdict.title;
  $('#line').textContent = verdict.line;
  const side = sides.find((s) => doshas[s].length);
  const tip = doshas[side]?.[0];
  const best = [...kootas].filter((k) => !k.missing).sort((x, y) => y.score - x.score)[0];
  $('#insight').innerHTML = tip
    ? `<strong>@${esc(result[side].login)} · ${tip.name}</strong>${esc(tip.why)}<b>${esc(tip.remedy)}</b>`
    : `<strong>${best.name} · ${best.score}/${best.max} gunas</strong>${best.note}<b>See the breakdown</b>`;
  $('#insight').onclick = () => selectPage(tip ? 'remedies' : 'breakdown');
  const missing = kootas.filter((k) => k.missing).length;
  $('#source').textContent = [
    source,
    a.followers === null || b.followers === null ? 'Limited search data' : '',
    missing ? `Half points for ${missing} of 8 comparisons with missing data` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  $('#charts-kundli').innerHTML = sides
    .map((s) => `<div><h3 class="dot-${s}">@${esc(result[s].login)}</h3>${kundliChart(result[s], s)}</div>`)
    .join('');
  $('#kootas').innerHTML = kootaRows(kootas);
  document.querySelectorAll('.key').forEach((key) => {
    key.innerHTML = `<div class="legend"><span class="dot-a">@${esc(a.login)}</span><span class="dot-b">@${esc(b.login)}</span></div>`;
  });
  const silent = [a, b]
    .filter((s) => !s.sampledCommits)
    .map((s) => `<p class="muted">No commits to plot for @${esc(s.login)}.</p>`)
    .join('');
  $('#hours').innerHTML = silent + (a.sampledCommits || b.sampledCommits ? hourChart(a, b) : '');
  $('#days').innerHTML = a.sampledCommits || b.sampledCommits ? dayChart(a, b) : silent;
  $('#languages').innerHTML = languageBars(a, b);
  $('#table').innerHTML = statsTable(a, b);
  $('#doshas').innerHTML = sides
    .map((s) => {
      const list = doshas[s]
        .map(
          (d) => `<li><strong>${d.name}</strong><p>${esc(d.why)}</p><p class="remedy">${esc(d.remedy)}</p></li>`,
        )
        .join('');
      return `<div><h3 class="dot-${s}">@${esc(result[s].login)}</h3><ul>${list || '<li>No dosha found. Shubh!</li>'}</ul></div>`;
    })
    .join('');
  $('#save').onclick = () => saveCard(result, source);
  screen('result');
  selectPage('verdict');
  $('#title').focus({ preventScroll: true });
}

async function readPair(sample) {
  if (sample) return [DEMO, DEMO.follows, 'Fictional sample'];
  const logins = sides.map((s) => {
    const input = $('.username', card(s));
    if (people[s].viewer) return people[s].viewer.login;
    try {
      return normalizeLogin(input.value);
    } catch {
      throw new Error('Enter a GitHub username or profile URL for developer ' + (sides.indexOf(s) + 1) + '.');
    }
  });
  if (logins[0].toLowerCase() === logins[1].toLowerCase())
    throw new Error('Pick two different profiles. Self-love gets a perfect score.');
  const saved = !people.a.viewer && !people.b.viewer && snapshotFor(...logins);
  if (saved) return [saved.profiles, saved.follows, 'Saved public profiles'];
  const [first, second] = await Promise.all(sides.map((s, i) => loadPerson(s, logins[i])));
  const [aFollowsB, bFollowsA] = await Promise.all([follows(first, second), follows(second, first)]);
  return [{ a: first.profile, b: second.profile }, { aFollowsB, bFollowsA }, 'GitHub profiles'];
}

async function runMatch(sample) {
  const request = (pending = {});
  setStatus('');
  screen('reading');
  $('#cancel').focus({ preventScroll: true });
  $('#reading h2').textContent = 'Reading the commits…';
  request.cue = setTimeout(() => {
    $('#reading h2').textContent = 'Matching 36 gunas…';
  }, 550);
  try {
    const [pair] = await Promise.all([
      readPair(sample),
      wait(matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1150),
    ]);
    if (request === pending) render(...pair);
  } catch (error) {
    if (request !== pending) return;
    screen('form');
    if (error.resetAt) showRateLimit(error);
    else
      setStatus(
        error instanceof TypeError ? 'GitHub is unavailable. Try a sample match offline.' : error.message,
        true,
      );
  } finally {
    clearTimeout(request.cue);
  }
}

async function saveCard({ a, b, total, verdict }, source) {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 900;
  const ctx = canvas.getContext('2d');
  const sky = new Image();
  sky.src = 'assets/sky.webp';
  await Promise.all([document.fonts.ready, sky.decode()]);
  ctx.drawImage(sky, 0, 0, 1600, 900);
  ctx.textAlign = 'center';
  const print = (text, font, y, color = '#fff4df') => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(text, 800, y, 930);
  };
  const gold = '#ffd187';
  print('Git Kundli', '600 64px Fraunces', 168, gold);
  print('@' + a.login + '   ×   @' + b.login, '500 39px DM', 270);
  print(total + ' / 36', '550 142px Fraunces', 451, gold);
  print(verdict.title, '500 70px Fraunces', 567);
  print(verdict.line, '450 35px DM', 635);
  print(source + ' · For fun only', '500 24px DM', 735);
  const link = document.createElement('a');
  link.download = 'git-kundli-' + a.login + '-' + b.login + '.png';
  link.href = canvas.toDataURL();
  link.click();
}

setupAccounts();
initTooltip();
$('#guide').onclick = () => $('#about').showModal();
$('#form').onsubmit = (e) => {
  e.preventDefault();
  runMatch(false);
};
$('#demo').onclick = () => runMatch(true);
$('#again').onclick = $('#cancel').onclick = () => {
  clearTimeout(pending?.cue);
  pending = null;
  screen('form');
  $('#go').focus({ preventScroll: true });
};
document
  .querySelectorAll('[data-page]')
  .forEach((button) => (button.onclick = () => selectPage(button.dataset.page)));

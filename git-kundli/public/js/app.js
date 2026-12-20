import { match } from './engine.js';
import { checkFollow, createClient, fetchProfile, fetchProfileBySearch, fetchViewer, normalizeLogin } from './github.js';
import { dayChart, esc, hourChart, kootaRows, kundliChart, languageBars, scoreRing, statsTable } from './charts.js';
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
  if (!viewer) return;
  $('.signed-in img', root).src = viewer.avatarUrl;
  $('.signed-in strong', root).textContent = `@${viewer.login}`;
  $('.signed-in small', root).textContent = viewer.seesPrivate ? 'Connected, private repos included' : 'Connected, public data only';
}

async function useToken(side, token) {
  const viewer = await fetchViewer(createClient({ token }));
  people[side] = { token, viewer };
  renderCard(side);
  setStatus(`Person ${side.toUpperCase()} connected as @${viewer.login}.`);
}

async function postJson(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error_description || data.error || `Request failed (${res.status}).`);
  return data;
}

// GitHub device flow: each person types a code on github.com, on any device,
// so two people can connect two accounts from one screen.
async function connect(side) {
  if (!oauthReady) {
    $('#setup').showModal();
    return;
  }
  cancelDevice?.();
  const start = await postJson('/api/device/code', { includePrivate: $('.private', card(side)).checked });
  const dialog = $('#device');
  $('#device-code').textContent = start.user_code;
  $('#device-link').href = start.verification_uri;
  $('#device-who').textContent = `Person ${side.toUpperCase()}`;
  dialog.showModal();

  let cancelled = false;
  cancelDevice = () => {
    cancelled = true;
    dialog.close();
  };
  dialog.onclose = () => { cancelled = true; };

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
    return await cached(localStorage, `follow:${from.profile.login}>${to.profile.login}`, () => checkFollow(from.get, from.profile.login, to.profile.login));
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
    $('#status').textContent = `${error.message} Ready in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}. "Try with sample data" works meanwhile.`;
  };
  setStatus('', true);
  tick();
  countdown = setInterval(tick, 1000);
}

function render(result, profiles, badge = '') {
  const { a, b, total, verdict, doshas, kootas } = result;
  const face = (profile, side) => `
    <figure class="face side-${side}">
      ${profile.avatarUrl ? `<img src="${esc(profile.avatarUrl)}" alt="">` : `<span class="avatar">${esc(profile.name[0])}</span>`}
      <figcaption><strong>${esc(profile.name)}</strong><span class="dot-${side}">@${esc(profile.login)}</span></figcaption>
    </figure>`;

  $('#hero').innerHTML = `${face(profiles.a, 'a')}
    <div class="score">${scoreRing(total)}
      <h2 class="level-${verdict.level}">${verdict.level === 'good' ? '✦' : '⚠'} ${verdict.title}</h2>
      <p>${verdict.line}</p>
      ${badge ? `<p class="badge">${esc(badge)}</p>` : ''}
    </div>${face(profiles.b, 'b')}`;

  $('#charts-kundli').innerHTML = sides.map((side) => {
    const s = side === 'a' ? a : b;
    return `<div><h3 class="dot-${side}">@${esc(s.login)}</h3>${kundliChart(s, side)}</div>`;
  }).join('');

  $('#kootas').innerHTML = kootaRows(kootas);
  const legend = `<p class="legend"><span class="dot-a">${esc(a.login)}</span><span class="dot-b">${esc(b.login)}</span></p>`;
  const timing = a.sampledCommits || b.sampledCommits;
  const noTiming = '<p class="muted">No public commits for either person, so there is nothing to plot.</p>';
  const silent = [a, b].filter((s) => !s.sampledCommits).map((s) => `<p class="muted">@${esc(s.login)} has no public commits to plot.</p>`).join('');
  $('#hours').innerHTML = timing ? legend + silent + hourChart(a, b) : noTiming;
  $('#days').innerHTML = timing ? legend + silent + dayChart(a, b) : noTiming;
  $('#languages').innerHTML = legend + languageBars(a, b);
  $('#table').innerHTML = statsTable(a, b);

  $('#doshas').innerHTML = sides.map((side) => {
    const s = side === 'a' ? a : b;
    const list = doshas[side].map((d) => `<li><strong>⚠ ${d.name}</strong><p>${esc(d.why)}</p><p class="remedy">Upay: ${d.remedy}</p></li>`).join('');
    return `<div><h3 class="dot-${side}">@${esc(s.login)}</h3><ul>${list || '<li>✓ No dosha found. Shubh!</li>'}</ul></div>`;
  }).join('');

  const partial = [profiles.a, profiles.b].some((p) => p.followers === null);
  if (partial) $('.score').insertAdjacentHTML('beforeend', '<p class="badge">Public search mode: followers and follow status unknown</p>');

  $('#result').hidden = false;
  $('#result').scrollIntoView({ behavior: 'smooth' });
}

async function runMatch(event) {
  event.preventDefault();
  const button = $('#go');
  button.disabled = true;
  $('#result').hidden = true;
  try {
    setStatus('Reading the stars (and your commits)…');
    // Check the names before spending any API calls on them.
    const logins = sides.map((side) => people[side].viewer?.login ?? normalizeLogin($('.username', card(side)).value));
    if (logins[0].toLowerCase() === logins[1].toLowerCase()) throw new Error('Both sides are the same account. Self-love scores are not supported.');
    const saved = !people.a.viewer && !people.b.viewer && snapshotFor(...logins);
    if (saved) {
      render(match(saved.profiles.a, saved.profiles.b, saved.follows), saved.profiles);
      setStatus('');
      return;
    }
    const [first, second] = await Promise.all(sides.map((side, i) => loadPerson(side, logins[i])));
    const [aFollowsB, bFollowsA] = await Promise.all([follows(first, second), follows(second, first)]);
    const profiles = { a: first.profile, b: second.profile };
    render(match(profiles.a, profiles.b, { aFollowsB, bFollowsA }), profiles);
    setStatus('');
  } catch (error) {
    if (error.resetAt) showRateLimit(error);
    else setStatus(error.message, true);
  } finally {
    button.disabled = false;
  }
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
    tip.style.top = `${y + 14}px`;
    const crosshair = $('.crosshair', svg);
    if (crosshair && target.dataset.x) {
      crosshair.setAttribute('x1', target.dataset.x);
      crosshair.setAttribute('x2', target.dataset.x);
      crosshair.classList.add('on');
    }
  };
  document.addEventListener('pointermove', show);
  document.addEventListener('focusin', show);
  document.addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
}

function init() {
  for (const side of sides) {
    const root = card(side);
    $('.connect', root).addEventListener('click', () => connect(side).catch((e) => setStatus(e.message, true)));
    $('.use-token', root).addEventListener('click', async () => {
      const input = $('.token', root);
      const token = input.value.trim();
      if (!token) return;
      try {
        await useToken(side, token);
        input.value = '';
      } catch (error) {
        setStatus(error.message, true);
      }
    });
    $('.disconnect', root).addEventListener('click', () => {
      people[side] = { token: null, viewer: null };
      renderCard(side);
    });
    renderCard(side);
  }
  sides.forEach((side, i) => { $('.username', card(side)).value = SNAPSHOT_LOGINS[i]; });
  $('#form').addEventListener('submit', runMatch);
  $('#demo').addEventListener('click', () => {
    render(match(DEMO.a, DEMO.b, DEMO.follows), DEMO, 'Sample data');
    setStatus('');
  });
  initTooltip();
  fetch('/api/config').then((r) => r.json()).then((c) => { oauthReady = c.oauth; serverToken = c.proxy; }).catch(() => {});
}

init();

// Helixar Systems, 2035: a fictional AI layoff call, drawn on top of your own Google Meet tab.
// Everything is local: no network calls, nothing recorded, nobody else in the call sees it.
// DOM is built with createElement only, because Meet enforces Trusted Types.
(() => {
  const MEETING_CODE = 'qzj-ouxx-sbd'; // the show auto-starts in this meeting
  const practice = document.currentScript?.hasAttribute('data-practice');
  const SPEED = window.__HR_SPEED || 1; // tests speed the show up
  const W = 640;
  const H = 480;

  let show = null; // the running show, or null
  let autoStarted = false;

  const inCall = () => !!document.querySelector('button[aria-label*="Leave call" i]');

  if (!practice) setInterval(() => {
    const live = inCall();
    if (show) {
      // Leaving the call ends the show and frees the camera. Joining again starts it over.
      if (show.wasInCall && !live) {
        stop();
        autoStarted = false;
      } else if (live) {
        show.wasInCall = true;
      }
    } else if (!autoStarted && live && location.pathname.includes(MEETING_CODE)) {
      autoStarted = true;
      start();
    }
  }, 500);

  window.addEventListener('keydown', (e) => {
    if (!practice && e.altKey && e.shiftKey && e.code === 'KeyL') {
      e.preventDefault();
      show ? stop() : start();
    } else if (show && !show.sentenced && e.key === 'Escape') {
      stop();
    } else if (show && e.key === 'ArrowRight') {
      e.preventDefault();
      show.skip?.();
    }
  }, true);

  // ---------- DOM helpers ----------

  function el(tag, cls, text, parent) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }

  const CSS = `
    :host { all:initial; color-scheme:dark; }
    * { box-sizing:border-box; font-family:DM,system-ui,sans-serif; }
    .stage { position:absolute; inset:0; color:#fafaff; overflow:hidden; background:#12131c; }
    .tiles { position:absolute; inset:18px 18px 116px; display:flex; gap:16px; }
    .tile { flex:1; min-width:0; min-height:0; position:relative; overflow:hidden; background:#1c2036; border:1px solid #ffffff1a; border-radius:18px; }
    .tile canvas,.tile video,.tile img { width:100%; height:100%; display:block; object-fit:cover; }
    .tile canvas { object-fit:contain; background:linear-gradient(#0a1024,#2a2456); }
    .tile video { transform:scaleX(-1); }
    .nocam { position:absolute; inset:0; display:grid; place-items:center; font-size:76px; }
    .name { position:absolute; bottom:14px; left:14px; background:#11121fcb; padding:6px 12px; border-radius:8px; font-size:14px; font-weight:550; z-index:5; }
    .name::before { content:''; width:7px; height:7px; display:inline-block; border-radius:50%; background:#71e7bd; margin-right:8px; }
    .caption { position:absolute; inset:auto 5vw 8px; height:94px; display:flex; gap:14px; justify-content:center; padding-top:3px; }
    .caption[hidden] { display:none; }
    .caption > div:last-child { width:min(85vw,870px); }
    .avatar { flex:none; width:38px; height:38px; border-radius:50%; background:#aba6ff; color:#17172a; display:grid; place-items:center; font-size:17px; font-weight:750; }
    .who { font-size:13px; color:#c5bcff; font-weight:680; letter-spacing:.05em; margin:0 0 3px; }
    .words { font-size:clamp(18px,1.6vw,23px); line-height:1.35; color:white; }
    .shade { position:absolute; inset:0; background:#07081491; backdrop-filter:blur(5px); display:grid; place-items:center; z-index:10; }
    .card { position:relative; color:#f8f9ff; background:#1a1a29; border-radius:20px; border:1px solid #55566c; padding:32px; width:min(545px,92%); text-align:center; overflow:auto; max-height:96%; box-shadow:0 24px 44px #0004; }
    .card h2 { margin:0 0 8px; font-size:clamp(24px,3vw,34px); letter-spacing:-.04em; }
    .card p { margin:0 auto 22px; max-width:35ch; color:#cccbe0; }
    button { border:0; border-radius:12px; padding:14px 20px; margin:5px; font-size:16px; font-weight:640; cursor:pointer; }
    button:hover { filter:brightness(1.12); }
    button:focus-visible { outline:2px solid white; outline-offset:3px; }
    .blue { background:#c2baff; color:#201c3a; }
    .red { background:#4a2938; color:#ffb8c5; }
    .bar { position: absolute; top: -2%; height: 104%; width: 1.4%; border-radius: 6px; z-index: 3;
      background: #ffd9d9; box-shadow: 0 0 8px 3px #ff2d4a, 0 0 26px 8px rgba(255,45,74,.55); }
    .cross { position: absolute; left: -2%; width: 104%; height: 1.4%; z-index: 3;
      background: #ffd9d9; box-shadow: 0 0 8px 3px #ff2d4a, 0 0 26px 8px rgba(255,45,74,.55); }
    .drop { animation: drop .5s cubic-bezier(.5,0,.8,1) both; }
    @keyframes drop { from { transform: translateY(-110%); } }
    .plate { position: absolute; left: 50%; bottom: 44px; transform: translateX(-50%); z-index: 4; background: rgba(5,8,15,.92);
      border: 1px solid #ff2d4a; color: #ff8a98; padding: 8px 16px; font: 700 clamp(11px,1.25vw,17px) monospace; white-space: nowrap; }
    .stamp { position: absolute; left: 50%; top: 42%; transform: translate(-50%,-50%) rotate(-8deg); z-index: 8;
      border: 6px solid #ff5a4f; color: #ff5a4f; background: rgba(0,0,0,.75); padding: 16px 28px; border-radius: 12px;
      text-align: center; font-size:clamp(17px,2.7vw,34px); font-weight: 900; width: max-content; max-width: 90%; animation: slam .35s ease-in both; }
    @keyframes slam { from { transform: translate(-50%,-50%) rotate(-8deg) scale(4); opacity: 0; } }
    .red-flash { animation: siren .5s 6 alternate; }
    @keyframes siren { from { box-shadow: inset 0 0 80px #f00; } to { box-shadow: inset 0 0 80px #00f; } }
    @media (max-width:760px) {
      .tiles { inset:8px 8px 108px; gap:8px; flex-direction:column; }
      .name { font-size:12px; padding:5px 8px; left:8px; bottom:6px; }
      .plate { padding:6px 9px; bottom:37px; }
      .caption { inset:auto 12px 4px; gap:8px; }
      .caption > div:last-child { width:100%; }
      .avatar { display:none; }
      .words { font-size:16px; }
      .card { padding:22px 14px; }
      button { font-size:15px; margin:6px 0; width:100%; }
      .stamp { padding:12px; }
    }
    @media (max-height:520px) {
      .tiles { flex-direction:row; }
      .name { font-size:11px; }
      .plate { white-space:normal; text-align:center; }
      .card { padding:10px; }
      .card p { margin-bottom:6px; }
      .card button { padding:8px; }
    }
    @media (prefers-reduced-motion:reduce) { * { animation:none!important; } }
  `;

  // ---------- sound (all synthesized) ----------

  function makeAudio() {
    const ctx = new AudioContext();
    ctx.resume();
    const out = ctx.createGain();
    out.gain.value = 0.5;
    out.connect(ctx.destination);
    const voiceBus = ctx.createGain();
    const meter = ctx.createAnalyser();
    meter.fftSize = 256;
    voiceBus.connect(meter);
    meter.connect(out);
    const scheduled = new Set();
    const samples = new Uint8Array(meter.fftSize);

    function tone({ type = 'sine', from, to = from, at = 0, dur, gain = 0.3, bus = out, formant }) {
      const t = ctx.currentTime + at;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(from, t);
      osc.frequency.exponentialRampToValueAtTime(to, t + dur);
      amp.gain.setValueAtTime(0.0001, t);
      amp.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.04, dur / 3));
      amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      if (formant) {
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = formant;
        f.Q.value = 4;
        osc.connect(f).connect(amp);
      } else {
        osc.connect(amp);
      }
      amp.connect(bus);
      scheduled.add(osc);
      osc.onended = () => scheduled.delete(osc);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }

    return {
      tone,
      mute(muted) { out.gain.setTargetAtTime(muted ? 0 : 0.5, ctx.currentTime, 0.01); },
      skip() { for (const osc of scheduled) osc.stop(); },
      level() {
        meter.getByteTimeDomainData(samples);
        let peak = 0;
        for (const s of samples) peak = Math.max(peak, Math.abs(s - 128));
        return Math.min(1, peak / 50);
      },
      babble(seconds) {
        for (let at = 0; at < seconds; at += 0.11 + Math.random() * 0.09) {
          const pitch = 170 + Math.random() * 160;
          tone({ type: 'sawtooth', from: pitch, to: pitch * (0.8 + Math.random() * 0.5), at, dur: 0.12,
            gain: 0.9, bus: voiceBus, formant: [500, 800, 1200, 1800][(Math.random() * 4) | 0] });
        }
      },
      yawn() {
        tone({ type: 'sawtooth', from: 200, to: 430, dur: 0.9, gain: 0.8, bus: voiceBus, formant: 700 });
        tone({ type: 'sawtooth', from: 430, to: 90, at: 0.9, dur: 1.8, gain: 0.8, bus: voiceBus, formant: 600 });
      },
      vibe(seconds) {
        const tune = [392, 466, 523, 466, 392, 349, 392, 311];
        for (let i = 0, at = 0; at < seconds; i++, at += 0.25) {
          if (i % 2 === 0) tone({ from: 130, to: 40, at, dur: 0.18, gain: 0.8 });
          else tone({ type: 'square', from: 7000, at, dur: 0.04, gain: 0.04 });
          tone({ type: 'triangle', from: tune[i % tune.length], at, dur: 0.22, gain: 0.5, bus: voiceBus });
        }
      },
      chime() { [660, 880].forEach((f, i) => tone({ from: f, at: i * 0.18, dur: 0.5, gain: 0.25 })); },
      deny() { [0, 0.22].forEach((at) => tone({ type: 'square', from: 140, at, dur: 0.18, gain: 0.12 })); },
      glitch() { for (let i = 0; i < 12; i++) tone({ type: 'square', from: 100 + Math.random() * 1800, at: i * 0.045, dur: 0.03, gain: 0.08 }); },
      drumroll(seconds) { for (let at = 0; at < seconds; at += 0.06) tone({ type: 'triangle', from: 180, to: 90, at, dur: 0.05, gain: 0.15 + at / seconds / 3 }); },
      siren() { for (let i = 0; i < 6; i++) tone({ type: 'square', from: i % 2 ? 900 : 600, at: i * 0.35, dur: 0.33, gain: 0.08 }); },
      clang() { [220, 587, 931, 1480].forEach((f) => tone({ type: 'square', from: f, dur: 1.2, gain: 0.08 })); },
      close() { ctx.close(); },
    };
  }

  // ---------- the AI officer's face ----------

  function drawOfficer(g, t, mood, mouth, enforcing) {
    const oval = (x, y, rx, ry, fill, rot = 0) => {
      g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); g.fillStyle = fill; g.fill();
    };
    const line = (pts, width = 6, color = '#232a3a') => {
      g.beginPath(); g.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 4) g.quadraticCurveTo(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]);
      g.lineWidth = width; g.strokeStyle = color; g.lineCap = 'round'; g.stroke();
    };
    const glow = enforcing ? '#ff2d4a' : '#5adcff';

    // night skyline behind a glass wall
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0a1024'); sky.addColorStop(1, '#2a2456');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    [200, 300, 150, 260, 120, 180, 320, 230, 280].forEach((tall, i) => {
      g.fillStyle = '#0b0f1e'; g.fillRect(i * 74, H - tall, 62, tall);
      g.fillStyle = 'rgba(255,214,140,.55)';
      for (let y = H - tall + 14; y < H; y += 26) for (let x = 0; x < 3; x++) if ((i * 7 + x * 5 + y) % 4) g.fillRect(i * 74 + 10 + x * 17, y, 6, 9);
    });
    g.fillStyle = glow; g.font = '600 15px monospace'; g.textAlign = 'left';
    g.fillText('HELIXAR SYSTEMS  ·  2035', 60, 40);

    const bob = mood === 'vibe' ? Math.abs(Math.sin(t * Math.PI * 2)) * 22 : Math.sin(t * 1.5) * 4;
    const tilt = mood === 'vibe' ? Math.sin(t * Math.PI * 2) * 0.17 : mood === 'yawn' ? -0.12 : mood === 'think' ? 0.12 : Math.sin(t * 0.7) * 0.02;

    // high-collar suit
    oval(320, 505, 195, 128, '#161c2c');
    g.fillStyle = '#222b40'; g.fillRect(272, 362, 96, 52);
    line([272, 405, 296, 440, 320, 480], 3, glow); line([368, 405, 344, 440, 320, 480], 3, glow);

    g.save();
    g.translate(320, 236 + bob); g.rotate(tilt);
    oval(0, -10, 146, 168, '#b9c4d8'); // silver hair
    g.fillStyle = '#b9c4d8'; g.fillRect(-146, -10, 292, 120);
    oval(0, 8, 118, 148, '#e3d5d0');
    oval(-38, -112, 104, 38, '#cdd6e6', -0.28); oval(68, -110, 68, 32, '#cdd6e6', 0.4);
    line([-108, 30, -84, 40, -70, 74], 2, glow); line([108, 30, 84, 40, 70, 74], 2, glow); // seams
    line([0, -98, 0, -86, 0, -72], 2, glow);
    oval(-122, 4, 9, 9, glow);

    const closed = (t % 4.1) < 0.12 || mood === 'yawn' || mood === 'vibe';
    for (const side of [-1, 1]) {
      const x = side * 50;
      if (closed) {
        line([x - 24, -18, x, mood === 'vibe' ? -32 : -6, x + 24, -18]);
      } else {
        oval(x, -18, 25, mood === 'shock' ? 24 : 14, '#fff');
        const dx = mood === 'think' ? 9 : Math.sin(t * 1.3) * 6;
        const dy = mood === 'think' ? -6 : 0;
        oval(x + dx, -18 + dy, mood === 'shock' ? 6 : 10, mood === 'shock' ? 6 : 10, glow);
        oval(x + dx, -18 + dy, 4, 4, '#06101c');
      }
      const lift = mood === 'talk' ? Math.sin(t * 7 + side) * 4 : mood === 'shock' ? -16 : mood === 'think' && side > 0 ? -16 : enforcing ? side * -4 : 0;
      line([x - 28, -52 + lift, x, -62 + lift, x + 28, -52 + lift], 6, '#59627a');
    }
    line([-4, -4, 12, 34, -6, 36], 4, '#bfa9a6'); // nose

    const lips = '#8f4a5c';
    if (mood === 'yawn') {
      const open = 24 + 34 * Math.abs(Math.sin(t * 1.4));
      oval(0, 80, 32 + open / 5, open, '#3a0f1c');
    } else if (mood === 'shock') {
      oval(0, 84, 28, 38, '#3a0f1c');
    } else if (mood === 'vibe') {
      oval(0, 78, 17, 14 + mouth * 10, '#3a0f1c');
    } else if (mouth > 0.05) {
      oval(0, 78, 38 - mouth * 8, 5 + mouth * 30, '#3a0f1c'); oval(0, 71, 22, 4, '#fff');
    } else {
      line([-34, 78, 0, mood === 'think' ? 70 : 86, 34, 78], 6, lips);
    }
    g.restore();

    // status read-outs
    if (mood === 'think') {
      g.beginPath(); g.arc(560, 90, 30, t * 5, t * 5 + 4.2); g.lineWidth = 7; g.strokeStyle = glow; g.stroke();
    }
    if (mood === 'vibe') {
      g.fillStyle = glow;
      for (let i = 0; i < 14; i++) {
        const tall = 12 + Math.abs(Math.sin(t * 8 + i * 1.7)) * 60;
        g.fillRect(440 + i * 12, 120 - tall, 7, tall);
      }
    }
    g.fillStyle = 'rgba(120,220,255,.06)';
    for (let y = (t * 30) % 6; y < H; y += 6) g.fillRect(0, y, W, 2);
  }

  // ---------- the show ----------

  if (practice) {
    // Loaded as an ordinary script only by the local, simulated inbox.
    window.Helixar = {
      join(camera) { if (!show) start(camera); },
      skip() { show?.skip?.(); },
      mute(muted) { show?.audio.mute(muted); },
      stop,
      drawOfficer,
    };
    window.addEventListener('pagehide', stop);
  }

  async function start(useCamera = true) {
    const host = el('div');
    host.id = 'helixar-call';
    host.style.cssText = 'position:fixed;left:0;right:0;top:0;bottom:80px;z-index:2147483647'; // Meet's toolbar stays usable
    const root = host.attachShadow({ mode: 'open' });
    el('style', '', CSS, root);
    const stage = el('div', 'stage', '', root);
    const tiles = el('div', 'tiles', '', stage);

    const hrTile = el('div', 'tile', '', tiles);
    const canvas = el('canvas', '', '', hrTile);
    canvas.width = W; canvas.height = H;
    el('div', 'name', 'AURA · Workforce Transition Officer (AI)', hrTile);

    const myTile = el('div', 'tile', '', tiles);
    el('div', 'name', 'You', myTile);
    const caption = el('div', 'caption', '', stage);
    caption.hidden = true;
    el('div', 'avatar', 'A', caption);
    const speech = el('div', '', '', caption);
    speech.setAttribute('aria-live', 'polite');
    el('div', 'who', 'AURA', speech);
    const words = el('div', 'words', '', speech);
    const line = el('div', '', '', words);
    document.documentElement.appendChild(host);

    const run = show = { host, audio: makeAudio(), stream: null, mood: 'idle', police: false, skip: null };
    if (practice && !useCamera) showGuest(myTile);
    else attachCamera(run, myTile);

    const g = canvas.getContext('2d');
    const t0 = performance.now();
    (function frame() {
      if (show !== run) return;
      drawOfficer(g, (performance.now() - t0) / 1000, run.mood, run.audio.level(), run.police);
      requestAnimationFrame(frame);
    })();

    const alive = () => show === run;
    const phase = (name) => {
      host.dataset.phase = name;
      if (practice) window.dispatchEvent(new CustomEvent('helixar', { detail:name }));
    };
    const wait = (seconds) => new Promise((resolve) => {
      const done = () => { clearTimeout(timer); run.skip = null; if (alive()) resolve(); };
      const timer = setTimeout(done, (seconds * 1000) / SPEED);
      run.skip = () => { run.audio.skip(); done(); };
    });
    // Speak a line: captions stream in word by word, as Meet's do.
    let typing;
    const say = async (text, mood = 'talk', seconds = 3.5, sound = 'babble') => {
      run.mood = mood;
      const all = text.split(' ');
      speech.setAttribute('aria-busy', 'true');
      let shown = 1;
      clearInterval(typing);
      line.textContent = all[0];
      caption.hidden = false;
      typing = setInterval(() => {
        if (shown >= all.length || !alive()) return clearInterval(typing);
        line.textContent = all.slice(0, ++shown).join(' ');
      }, (seconds * 700) / all.length / SPEED);
      if (sound) run.audio[sound](seconds - 0.6);
      await wait(seconds);
      clearInterval(typing);
      line.textContent = text;
      speech.setAttribute('aria-busy', 'false');
      run.mood = 'idle';
    };
    const choose = (title, text, options) => new Promise((resolve) => {
      const shade = el('div', 'shade', '', stage);
      const card = el('div', 'card', '', shade);
      el('h2', '', title, card);
      el('p', '', text, card);
      for (const [label, cls, value] of options) {
        el('button', cls, label, card).onclick = () => { shade.remove(); resolve(value); };
      }
      if (practice) card.querySelector('button').focus();
    });

    // Act 1: the news
    phase('monologue');
    run.audio.chime();
    await wait(0.5);
    await say('Good evening. AI agents now do 94% of the work here.', 'talk', 2.5);
    await say('Haaaawwn… so your role is terminated.', 'yawn', 3, 'yawn');
    await say('♪ hm-hmm, da-da-dum ♪', 'vibe', 2.5, 'vibe');
    await say('You have two options.', 'talk', 1.5);

    // Act 2: the choice
    let percent = 2;
    for (;;) {
      phase('choice');
      caption.hidden = true;
      const choice = await choose('Decision required', 'HR has already negotiated on your behalf.', [
        [`Negotiate: retain ${percent}% of your salary`, 'blue', 'negotiate'],
        ['Resign', 'red', 'resign'],
      ]);
      if (!alive()) return;
      if (choice === 'resign') break;
      phase('negotiating');
      run.audio.deny();
      await say(`Your request for ${percent}% was reviewed by 40 million agents. Denied. Revised offer: lower.`, 'talk', 4.5);
      percent /= 2;
    }

    // Act 3: the thinking
    phase('thinking');
    await say('Resignation received. Hmmm. Processing… something… something…', 'think', 2.5, 'drumroll');
    await say('…cross-referencing clause 47… something… something…', 'think', 2.5, 'drumroll');

    // Act 4: jail
    phase('jail');
    run.police = true;
    run.audio.siren();
    stage.classList.add('red-flash');
    for (let i = 0; i < 9; i++) {
      const bar = el('div', 'bar drop', '', myTile);
      bar.style.left = `${3 + i * 11.4}%`;
      bar.style.animationDelay = `${i * 0.06}s`;
    }
    for (const top of ['14%', '80%']) {
      const cross = el('div', 'cross drop', '', myTile);
      cross.style.top = top;
    }
    const plate = el('div', 'plate', 'DETAINEE 4471 · NOTICE PERIOD', myTile);
    const stamp = el('div', 'stamp', 'RESIGNATION ON HOLD\n90-DAY NOTICE PERIOD', stage);
    stamp.style.whiteSpace = 'pre-line';
    await wait(0.6);
    run.audio.clang();
    await say('Notice Period Protocol engaged. Serve ninety days. No buyout. No leave. Knowledge transfer only.', 'talk', 4.5);
    stamp.remove();
    // No way out. The days crawl by and never reach 90, and Esc does nothing any more.
    phase('stuck');
    run.sentenced = true;
    caption.hidden = true;
    for (let day = 1; alive(); day = Math.min(89, day + 1)) {
      plate.textContent = `DAY ${day} OF 90 · KNOWLEDGE TRANSFER`;
      run.audio.tone({ type: 'square', from: 500, dur: 0.1, gain: 0.05 });
      await wait(3);
    }
  }

  function showGuest(tile, denied = false) {
    const portrait = el('img', '', '', tile);
    portrait.alt = 'Fictional guest';
    portrait.src = '/showcase/guest.webp';
    tile.querySelector('.name').textContent = denied ? 'Guest · Camera unavailable' : 'You · Guest portrait';
  }

  // Your own camera, shown only in this overlay. Meet has already been granted permission.
  async function attachCamera(run, tile) {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: true });
    } catch {
      if (practice) showGuest(tile, true);
      else el('div', 'nocam', '🙂', tile);
      return;
    }
    if (show !== run) return stream.getTracks().forEach((t) => t.stop());
    run.stream = stream;
    const video = el('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    tile.prepend(video);
    video.play().catch(() => {});
  }

  function stop() {
    if (!show) return;
    show.stream?.getTracks().forEach((t) => t.stop());
    show.audio.close();
    show.host.remove();
    show = null;
    if (practice) window.dispatchEvent(new CustomEvent('helixar', { detail:'ended' }));
  }
})();

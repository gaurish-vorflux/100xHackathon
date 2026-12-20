// Saas Bahu Cam controls: a slide-in sidebar, plus a small corner button on the web page only.
// In Google Meet nothing is on screen until you press Option+M.
// Used by the web page and by Google Meet. No HTML strings, so Trusted Types pages are fine.
(function (root) {
  'use strict';
  if (root.SaasBahuUI) return;

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; font: 13px/1.2 -apple-system, system-ui, sans-serif; color: #fff; }
    button { cursor: pointer; border: 0; background: none; }
    .glass { background: rgba(28, 15, 22, .94); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
      border: 1px solid rgba(255,255,255,.12); }
    .corner { position: fixed; right: 18px; bottom: 18px; display: flex; gap: 2px; padding: 4px; border-radius: 999px;
      z-index: 2147483646; transition: opacity .4s; }
    .corner.idle { opacity: 0; }
    .corner button { padding: 9px 14px; border-radius: 999px; }
    .corner button:hover { background: rgba(255,255,255,.14); }
    .fire { font-weight:700; color:#ffce74; }
    button:focus-visible { outline:2px solid #ffce74; outline-offset:-1px; }
    .corner.idle:focus-within { opacity:1; }
    .fire::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 8px; border-radius: 50%;
      background: #ff3b4e; }
    aside { position: fixed; top: 12px; right: 12px; bottom: 12px; width:min(300px,calc(100vw - 24px)); border-radius: 16px; padding: 12px;
      display: flex; flex-direction: column; gap: 2px; overflow: auto; z-index: 2147483647;
      transform: translateX(calc(100% + 24px)); visibility: hidden; transition: transform .25s, visibility .25s; }
    aside.open { transform: none; visibility: visible; }
    .row { display: flex; align-items: center; gap: 2px; border-radius: 9px; }
    .row:hover { background: rgba(255,255,255,.1); }
    .row.chosen { background: rgba(255,184,75,.19); }
    .pick { flex: 1; display: flex; align-items: center; gap: 10px; padding: 9px 8px; text-align: left; }
    kbd { width:22px; padding:3px 0; border:1px solid #fff3; border-radius:5px; color:#ffce74; text-align:center; font-weight:600; font-size:12px; }
    .pick span { font-size:14px; font-weight:600; }
    .chosen .pick span { color:#ffce74; }
    .note { padding:7px 9px; font-size:17px; opacity:.68; }
    .note.has { opacity: 1; color: #ffd75e; }
    h2 { margin: 2px 8px 8px; color:#ffce74; font:600 23px Georgia,serif; letter-spacing:-.04em; }
    hr { width: 100%; border: 0; border-top: 1px solid rgba(255,255,255,.12); margin: 8px 0; }
    label { display: flex; align-items: center; justify-content: space-between; padding: 5px 8px; cursor: pointer; }
    input[type=checkbox] { accent-color: #ffce74; margin: 0; }
    @media (prefers-reduced-motion: reduce) { aside, .corner { transition:none } }
    .hint { margin-top: auto; padding: 8px; font-size: 11px; opacity: .8; line-height: 1.6; }
  `;

  // options: meet (Alt shortcuts), auto, onFullscreen, onChange, extras [{label, value, change}]
  const EVERY = 10000; // auto mode: the first effect, this often

  function mount(SB, options = {}) {
    const host = document.createElement('div');
    host.id = 'saas-bahu-ui';
    const shadow = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    shadow.adoptedStyleSheets = [sheet];

    const make = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text) node.textContent = text;
      return node;
    };
    const button = (className, text, action, title) => {
      const node = make('button', className, text);
      node.type = 'button';
      node.title = title || '';
      node.onclick = (event) => {
        node.blur(); // so Space keeps firing the effect, not the last button
        action(event);
      };
      return node;
    };

    const names = Object.keys(SB.EFFECTS);
    let selected = names[0]; // Triple Zoom
    const rows = {};
    const notes = {};

    const corner = make('div', 'corner glass');
    const fire = button('fire', SB.EFFECTS[selected].label, () => SB.trigger(selected), 'Play effect');
    const side = make('aside', 'glass');
    const toggleSide = (open) => side.classList.toggle('open', open ?? !side.classList.contains('open'));
    corner.append(fire, button('menu', '☰', () => toggleSide(), 'All effects'));
    if (options.onFullscreen) corner.append(button('full', '⛶', options.onFullscreen, 'Full screen'));

    function choose(name) {
      selected = name;
      fire.textContent = SB.EFFECTS[name].label;
      for (const [key, row] of Object.entries(rows)) row.classList.toggle('chosen', key === name);
      toggleSide(false);
      SB.trigger(name);
    }

    // Each effect can carry one music file of your own. It stays saved in this browser.
    const picker = make('input');
    picker.type = 'file';
    picker.accept = 'audio/*';
    picker.hidden = true;
    let pickingFor = null;
    const showNotes = () => {
      for (const [name, note] of Object.entries(notes)) {
        note.classList.toggle('has', SB.hasSound(name));
        note.setAttribute('aria-label', 'Choose sound for ' + SB.EFFECTS[name].label);
        note.title = SB.hasSound(name) ? 'Your music is set. Click to change, Shift-click to remove.' : 'Add your music';
      }
    };
    picker.onchange = async () => {
      const file = picker.files[0];
      picker.value = '';
      if (!file) return;
      try {
        await SB.saveSound(pickingFor, file);
      } catch (error) {
        console.warn('[saas-bahu] could not read that audio file', error);
        alertLine.textContent = 'That file could not be played. Try an mp3 or wav.';
      }
      showNotes();
    };

    const heading = make('h2', '', 'Saas Bahu Cam');
    const close = button('close', '×', () => toggleSide(false), 'Close effects');
    close.setAttribute('aria-label', 'Close effects');
    close.style.cssText = 'float:right;font-size:22px';
    heading.prepend(close);
    side.append(heading);
    names.forEach((name, i) => {
      const row = make('div', 'row' + (name === selected ? ' chosen' : ''));
      const pick = button('pick', '', () => choose(name));
      pick.dataset.effect = name;
      pick.append(make('kbd', '', String((i + 1) % 10)), make('span', '', SB.EFFECTS[name].label));
      const note = button('note', '♪', async (event) => {
        if (event.shiftKey) {
          await SB.removeSound(name);
          showNotes();
          return;
        }
        pickingFor = name;
        picker.click();
      });
      rows[name] = row;
      notes[name] = note;
      row.append(pick, note);
      side.append(row);
    });
    const alertLine = make('div', 'hint');
    side.append(make('hr'));

    let auto = !!options.auto;
    let autoBox = null;
    const mountedAt = performance.now();
    const setAuto = (on) => {
      auto = on;
      autoBox.checked = on;
    };
    const ticker = setInterval(() => {
      if (!host.isConnected) return clearInterval(ticker);
      const waited = performance.now() - Math.max(SB.lastStart, mountedAt);
      if (auto && !SB.playing && !side.classList.contains('open') && waited >= EVERY) SB.trigger(names[0]);
    }, 250);

    const toggles = [
      ['Captions', 'captions'],
      ['Write text backwards', 'flipText'],
      ['Channel logo', 'logo'],
      ['Follow my face', 'track'],
      ['Play music here', 'sound'],
    ].map(([label, key]) => ({ label, value: SB.settings[key], change: (v) => (SB.settings[key] = v) }));
    toggles.unshift({ label: 'Auto every 10 s', value: auto, change: setAuto });
    for (const { label, value, change } of [...toggles, ...(options.extras || [])]) {
      const row = make('label', '');
      const box = make('input');
      box.type = 'checkbox';
      box.checked = value;
      box.onchange = () => {
        change(box.checked);
        options.onChange?.();
        box.blur();
      };
      if (change === setAuto) autoBox = box;
      row.append(make('span', '', label), box);
      side.append(row);
    }

    const prefix = options.meet ? '⌥' : '';
    alertLine.textContent = `${prefix}1–0 play · ${options.meet ? '' : 'Space replay · '}${prefix}M menu · ${prefix}A auto · ${prefix}X stop${options.meet ? '' : ' · F full screen'}`;
    side.append(alertLine, picker);
    shadow.append(...(options.meet ? [side] : [corner, side])); // no button inside a meeting
    document.body.append(host);
    SB.loadSounds().then(showNotes, (error) => console.warn('[saas-bahu] saved music did not load', error));

    // The corner button fades away while the mouse is still.
    let timer = 0;
    const wake = () => {
      corner.classList.remove('idle');
      clearTimeout(timer);
      timer = setTimeout(() => corner.classList.add('idle'), 2500);
    };
    wake();
    root.addEventListener('mousemove', wake);

    root.addEventListener(
      'keydown',
      (event) => {
        if (event.repeat || event.metaKey || event.ctrlKey || event.altKey !== !!options.meet) return;
        if (event.code === 'Space' && shadow.activeElement) return;
        const digit = /^(?:Digit|Numpad)(\d)$/.exec(event.code);
        if (digit) SB.trigger(names[(Number(digit[1]) + 9) % 10]);
        else if (event.code === 'KeyM') toggleSide();
        else if (event.code === 'KeyA') setAuto(!auto);
        else if (event.code === 'KeyX') {
          setAuto(false); // stop means stop
          SB.stopAll();
        }
        else if (event.code === 'Escape') toggleSide(false);
        else if (event.code === 'Space' && !options.meet) SB.trigger(selected);
        else if (event.code === 'KeyF' && !options.meet) options.onFullscreen?.();
        else return;
        event.preventDefault();
      },
      true,
    );

    return { host, toggleSide };
  }

  root.SaasBahuUI = { mount };
})(window);

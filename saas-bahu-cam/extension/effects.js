// The effects. Each one is { label, duration, draw(kit, t) }. Drawing only; sounds come from files.
// kit: ctx, W, H, face {x, y, s} in pixels, camera(options), head(...), text(...).
// Faces come from the detector; s is about the width of the face. All artwork is drawn here.
(function (root) {
  'use strict';
  if (root.SaasBahuEffects) return;

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const unit = (v) => clamp(v, 0, 1);
  const ease = (p) => 1 - Math.pow(1 - unit(p), 3);
  const fade = (t, len) => (t >= 0 && t < len ? 1 - t / len : 0);
  const within = (t, a, b) => t >= a && t < b;
  const mix = (a, b, p) => a + (b - a) * p;
  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;

  const flash = ({ ctx, W, H }, amount) => {
    if (amount <= 0) return;
    ctx.fillStyle = `rgba(255,255,255,${amount})`;
    ctx.fillRect(0, 0, W, H);
  };

  function oval(ctx, x, y, rx, ry, fill, tilt = 0) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, tilt, 0, TAU);
    ctx.fill();
  }

  function limb(ctx, points, width, colour) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    ctx.quadraticCurveTo(points[2], points[3], points[4], points[5]);
    ctx.stroke();
  }

  // ---- Triple zoom: the one serial effect. Snap times match the hits in sounds/triple.mp3. ----
  function tripleState(t) {
    const hits = [[0.25, 1.4, 0], [1.25, 1.9, -5], [2.05, 2.55, 4]];
    const s = { zoom: 1, rot: 0, blur: 0, flash: 0, shake: 0, mono: false, ghost: 0 };
    if (t < hits[0][0]) return s;
    let n = 0;
    for (let i = 1; i < hits.length; i++) if (t >= hits[i][0]) n = i;
    const [at, level, tilt] = hits[n];
    const dt = t - at;
    const from = n ? hits[n - 1][1] : 1;
    s.zoom = from + (level - from) * ease(dt / 0.13); // fast enough to read as a snap
    s.rot = tilt * DEG;
    s.blur = fade(dt, 0.18) * 1.2;
    s.flash = 0.6 * fade(dt, 0.12);
    s.shake = fade(dt, 0.22) * (0.3 + 0.2 * n);
    if (n === 2) s.zoom += 0.3 * unit((t - 2.2) / 3.2); // slow creep on the final close-up
    s.mono = within(t, 2.85, 3.25) || within(t, 3.7, 4.15);
    s.ghost = unit((t - 5.4) / 0.6);
    return s;
  }

  const triple = {
    label: 'Triple Zoom',
    duration: 6,
    state: tripleState,
    draw(kit, t) {
      const { ctx, W, H, face } = kit;
      const s = tripleState(t);
      // A face already near the camera needs less zoom than a small, far one.
      const zoom = s.zoom > 1 ? 1 + (s.zoom - 1) * clamp((0.24 * W) / face.s, 0.6, 1.3) : 1;
      const view = { zoom, rot: s.rot, shake: s.shake, filter: s.mono ? 'grayscale(1) contrast(1.7) brightness(1.15)' : 'saturate(1.35) contrast(1.15)' };
      kit.camera(view);
      if (s.blur > 0.01) {
        for (let i = 1; i <= 5; i++) kit.camera(Object.assign({}, view, { zoom: zoom * (1 + 0.06 * i * s.blur), alpha: 0.28 }));
      }
      const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.65);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, `rgba(0,0,0,${s.zoom > 1 ? 0.45 : 0.25})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      flash(kit, s.flash);
      if (s.ghost) kit.camera({ alpha: s.ghost });
    },
  };

  // ---- A monkey joins the call ------------------------------------------------------------
  function drawMonkey(ctx, x, y, size, pose) {
    const fur = '#7a4a26';
    const dark = '#5b351a';
    const skin = '#e8b98a';
    ctx.save();
    ctx.translate(x, y); // (x, y) is where it sits
    ctx.scale(size / 100, size / 100);
    ctx.rotate(pose.lean || 0);
    limb(ctx, [22, -18, 95, 0 + pose.wag * 20, 62, -70 + pose.wag * 14], 9, dark); // tail
    limb(ctx, [-20, -20, -52, -8, -34, 6], 15, fur); // legs
    limb(ctx, [20, -20, 52, -8, 34, 6], 15, fur);
    oval(ctx, 0, -36, 30, 36, fur);
    oval(ctx, 0, -30, 18, 25, skin);
    for (const side of [-1, 1]) {
      oval(ctx, side * 38, -92, 16, 17, fur);
      oval(ctx, side * 38, -92, 9, 10, skin);
    }
    oval(ctx, 0, -90, 38, 36, fur);
    oval(ctx, -12, -97, 16, 17, skin);
    oval(ctx, 12, -97, 16, 17, skin);
    oval(ctx, 0, -76, 27, 20, skin);
    for (const side of [-1, 1]) {
      oval(ctx, side * 11, -97, 7, 8, '#fff');
      oval(ctx, side * 10, -96, 3.6, 4.4, '#140a04');
      oval(ctx, side * 4, -82, 1.8, 2.4, dark);
    }
    if (pose.mouth > 0.1) oval(ctx, 0, -68, 11, 3 + 9 * pose.mouth, '#4a1616');
    else limb(ctx, [-11, -70, 0, -62, 11, -70], 3, dark);
    // Arms: waving, or reaching down to the given points (in its own coordinates).
    const hands = pose.reach || [[-62, -86 + pose.wag * 26], [62, -86 - pose.wag * 26]];
    hands.forEach(([hx, hy], i) => {
      const side = i ? 1 : -1;
      limb(ctx, [side * 22, -52, side * 72, -44, hx, hy], 13, fur);
      oval(ctx, hx, hy, pose.reach ? 20 : 10, pose.reach ? 15 : 10, skin, side * 0.3);
    });
    ctx.restore();
  }

  function banana(ctx, x, y, size, turn) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.fillStyle = '#ffd92e';
    ctx.beginPath();
    ctx.moveTo(-size, -size * 0.35);
    ctx.quadraticCurveTo(0, size * 0.9, size, -size * 0.45);
    ctx.quadraticCurveTo(0, size * 0.35, -size, -size * 0.35);
    ctx.fill();
    oval(ctx, size, -size * 0.45, size * 0.09, size * 0.09, '#5b3a12');
    ctx.restore();
  }

  const monkey = {
    label: 'Monkey Joins',
    duration: 6.5,
    draw(kit, t) {
      const { ctx, W, H, face } = kit;
      kit.camera({ shake: fade(t - 0.8, 0.25) * 0.8 });
      const headTop = face.y - face.s * 0.5;
      const size = clamp(headTop / 1.05, face.s * 0.45, face.s * 0.72); // smaller when you sit close
      const seatX = face.x;
      const seatY = Math.max(headTop, size * 1.05); // on the head, but not off the screen
      let x = seatX;
      let y = seatY;
      let lean = Math.sin(t * 5) * 0.08;
      if (t < 0.8) {
        const p = t / 0.8;
        x = mix(W + size, seatX, p);
        y = mix(H * 0.75, seatY, p) - Math.sin(Math.PI * p) * H * 0.35;
        lean = -0.5 * (1 - p);
      } else if (t > 5.4) {
        const p = (t - 5.4) / 0.9;
        x = mix(seatX, -size * 1.5, p);
        y = seatY - Math.sin(Math.PI * unit(p)) * H * 0.3 + p * p * H * 0.5;
        lean = -p;
      } else {
        y -= Math.abs(Math.sin((t - 0.8) * 7)) * size * 0.1;
      }
      const pose = { wag: Math.sin(t * 9), mouth: Math.max(0, Math.sin(t * 17)) * (within(t, 0.9, 2.4) ? 1 : 0.3), lean };
      if (within(t, 2.5, 3.9)) {
        // "Guess who?": both hands over your eyes.
        const reach = ease((t - 2.5) / 0.3) - ease((t - 3.6) / 0.3);
        const local = (px, py) => [((px - x) * 100) / size, ((py - y) * 100) / size];
        pose.reach = [-1, 1].map((side) => {
          const [ex, ey] = local(face.x + side * face.s * 0.18, face.y - face.s * 0.07);
          return [mix(side * 62, ex, reach), mix(-86, ey, reach)];
        });
        pose.lean = 0;
        pose.mouth = 0.6;
      }
      if (within(t, 3.9, 5.6)) {
        for (let i = 0; i < 16; i++) {
          const start = 3.9 + (i % 8) * 0.09 + (i > 7 ? 0.4 : 0);
          if (t < start) continue;
          const fall = t - start;
          banana(ctx, ((i * 0.137 + 0.06) % 1) * W, -H * 0.05 + fall * fall * H * 0.9 + fall * H * 0.2, H * 0.05, fall * 6 + i);
        }
      }
      drawMonkey(ctx, x, y, size, pose);
      if (within(t, 0.6, 2.4)) kit.text(['hoo', 'hoo hoo', 'hoo hoo hoo'][Math.min(2, Math.floor((t - 0.6) / 0.6))], W / 2, H * 0.88, H * 0.075);
      if (within(t, 2.4, 5.1)) {
        const jump = Math.abs(Math.sin(t * 11));
        kit.text('OOH OOH AA AA!', W / 2, H * (0.88 - 0.02 * jump), H * (0.09 + 0.012 * jump));
      }
    },
  };

  // ---- Thug life: pixel shades drop onto your eyes ------------------------------------------
  const SHADES = [
    '############################',
    '.##ww#######....##ww#######.',
    '..##ww#####......##ww#####..',
    '...########.......########..',
    '....######.........######...',
  ];

  function shades(ctx, x, y, width) {
    const cell = width / SHADES[0].length;
    SHADES.forEach((row, j) => {
      [...row].forEach((ch, i) => {
        if (ch === '.') return;
        ctx.fillStyle = ch === 'w' ? '#fff' : '#08080a';
        ctx.fillRect(x - width / 2 + i * cell, y + (j - 1.6) * cell, cell + 0.7, cell + 0.7);
      });
    });
  }

  // A single symbol, mirrored along with the captions.
  function glyph(kit, mark, x, y, size, colour) {
    const { ctx } = kit;
    ctx.save();
    ctx.translate(x, y);
    if (kit.flip) ctx.scale(-1, 1);
    ctx.fillStyle = colour;
    ctx.font = `900 ${size}px system-ui`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(mark, 0, 0);
    ctx.restore();
  }

  function chain(kit, x, y, s, drop) {
    const { ctx } = kit;
    const top = y + s * 0.55 - (1 - drop) * s;
    for (let i = 0; i <= 22; i++) {
      const p = i / 22;
      const cx = x + (p - 0.5) * s * 0.95;
      const cy = top + Math.sin(Math.PI * p) * s * 0.32;
      oval(ctx, cx, cy, s * 0.038, s * 0.03, '#b98a12', p * 2);
      oval(ctx, cx - s * 0.008, cy - s * 0.008, s * 0.022, s * 0.017, '#ffd84a', p * 2);
    }
    const medal = top + s * 0.42;
    oval(ctx, x, medal, s * 0.13, s * 0.13, '#b98a12');
    oval(ctx, x, medal, s * 0.105, s * 0.105, '#ffd84a');
    glyph(kit, '$', x, medal, s * 0.16, '#7a5600');
  }

  const thug = {
    label: 'Thug Life',
    duration: 6.2,
    draw(kit, t) {
      const { ctx, W, H, face } = kit;
      const hit = t >= 2;
      const zoom = hit ? 1.25 + 0.12 * fade(t - 2, 0.25) + 0.02 * fade((t - 2) % 0.67, 0.2) : 1 + 0.12 * (t / 2);
      const view = { zoom, filter: hit ? 'grayscale(1) contrast(1.35)' : 'none' };
      const at = kit.camera(view); // where the face landed after zooming
      const eyeY = at.y - at.s * 0.045;
      shades(ctx, at.x, mix(-H * 0.1, eyeY, unit(t / 2)), at.s * 0.86);
      if (hit) {
        chain(kit, at.x, at.y, at.s, ease((t - 2) / 0.3));
        kit.text('THUG LIFE', W / 2, H * 0.13, H * 0.14, '#fff', 'Impact, "Arial Black", sans-serif');
      }
      flash(kit, 0.6 * fade(t - 2, 0.18));
    },
  };

  // ---- Aliens borrow your head ----------------------------------------------------------------
  function ufo(ctx, x, y, w, t) {
    oval(ctx, x, y - w * 0.09, w * 0.2, w * 0.14, 'rgba(150,235,255,0.85)');
    oval(ctx, x, y, w * 0.5, w * 0.11, '#8d97a8');
    oval(ctx, x, y - w * 0.02, w * 0.42, w * 0.065, '#c9d2e0');
    for (let i = 0; i < 7; i++) {
      oval(ctx, x + (i - 3) * w * 0.13, y + w * 0.045, w * 0.022, w * 0.018, (i + Math.floor(t * 6)) % 2 ? '#ff3df2' : '#3dffa8');
    }
  }

  function alienHead(ctx, x, y, s, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(t * 3) * 0.08);
    ctx.fillStyle = '#7fe06a';
    ctx.beginPath();
    ctx.moveTo(0, s * 0.68);
    ctx.bezierCurveTo(-s * 0.95, s * 0.15, -s * 0.85, -s * 0.85, 0, -s * 0.85);
    ctx.bezierCurveTo(s * 0.85, -s * 0.85, s * 0.95, s * 0.15, 0, s * 0.68);
    ctx.fill();
    for (const side of [-1, 1]) {
      oval(ctx, side * s * 0.28, -s * 0.05, s * 0.21, s * 0.13, '#05070a', side * 0.5);
      oval(ctx, side * s * 0.23, -s * 0.09, s * 0.045, s * 0.03, '#fff', side * 0.5);
      oval(ctx, side * s * 0.05, s * 0.22, s * 0.012, s * 0.02, '#2d6b25');
    }
    limb(ctx, [-s * 0.14, s * 0.4, 0, s * (0.43 + 0.06 * Math.max(0, Math.sin(t * 14))), s * 0.14, s * 0.4], s * 0.025, '#2d6b25');
    ctx.restore();
  }

  const alien = {
    label: 'Alien Swap',
    duration: 7,
    draw(kit, t) {
      const { ctx, W, H, face } = kit;
      kit.camera({ filter: within(t, 1.2, 5.8) ? 'brightness(0.75) saturate(1.2)' : 'none' });
      const shipW = Math.max(face.s * 1.5, W * 0.22);
      const shipX = face.x + Math.sin(t * 2) * W * 0.015;
      const shipY = t < 6 ? mix(-shipW * 0.3, H * 0.11, ease(t / 1.1)) : mix(H * 0.11, -shipW * 0.4, (t - 6) / 0.8);
      if (within(t, 1.2, 5.6)) {
        const g = ctx.createLinearGradient(0, shipY, 0, face.y + face.s);
        g.addColorStop(0, 'rgba(120,255,150,0.65)');
        g.addColorStop(1, 'rgba(120,255,150,0.12)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(shipX - shipW * 0.18, shipY);
        ctx.lineTo(shipX + shipW * 0.18, shipY);
        ctx.lineTo(face.x + face.s * 0.85, face.y + face.s * 0.9);
        ctx.lineTo(face.x - face.s * 0.85, face.y + face.s * 0.9);
        ctx.fill();
      }
      // Up (1.6 to 3), gone, then dropped back (4.8 to 5.4).
      const away = t < 4 ? ease((t - 1.6) / 1.4) : 1 - unit((t - 4.8) / 0.6) ** 2;
      if (within(t, 1.6, 5.4)) {
        alienHead(ctx, face.x, face.y, face.s * 1.08, t);
        if (away < 0.97) {
          kit.head(face.x, mix(face.y, shipY + shipW * 0.1, away), mix(1, 0.25, away), away * Math.PI * (t < 4 ? 4 : -4));
        }
      }
      ufo(ctx, shipX, shipY, shipW, t);
      if (within(t, 3.1, 4.8)) kit.text('HELLO. I AM ALSO IN THIS MEETING.', W / 2, H * 0.88, H * 0.065, '#b6ff9e');
      if (within(t, 5.4, 6.6)) kit.text('PLEASE DO NOT TELL HR', W / 2, H * 0.88, H * 0.065, '#b6ff9e');
      flash(kit, 0.7 * fade(t - 5.4, 0.2));
    },
  };

  // ---- Big head: the ego inflates ------------------------------------------------------------
  const bighead = {
    label: 'Big Head',
    duration: 6,
    draw(kit, t) {
      const { ctx, W, H, face } = kit;
      kit.camera({ shake: fade(t - 4.3, 0.3) });
      if (t < 4.3) {
        const pumps = Math.min(3, Math.floor(t / 0.5));
        const step = (clamp((0.52 * W) / face.s, 1.45, 2.3) - 1) / 3;
        const size = 1 + step * (pumps + ease((t - pumps * 0.5) / 0.25) * (t < 1.5 ? 1 : 0));
        const wobble = Math.sin(t * 9) * 0.07 * unit(t - 1.5);
        kit.head(face.x, face.y - face.s * 0.22 * (size - 1), size, wobble);
      } else {
        const p = t - 4.3;
        for (let i = 0; i < 90; i++) {
          const angle = i * 2.4;
          const speed = face.s * (1.2 + ((i * 7) % 11) / 5);
          ctx.fillStyle = `hsl(${(i * 47) % 360} 90% 60%)`;
          ctx.fillRect(face.x + Math.cos(angle) * speed * p * 1.6, face.y + Math.sin(angle) * speed * p * 1.2 + p * p * H * 0.5, H * 0.014, H * 0.022);
        }
      }
      if (within(t, 1.6, 4.3)) kit.text('MY EGO AFTER ONE COMPLIMENT', W / 2, H * 0.89, H * 0.07);
      if (within(t, 4.4, 5.8)) kit.text('…and it is gone.', W / 2, H * 0.89, H * 0.07);
      flash(kit, 0.6 * fade(t - 4.3, 0.15));
    },
  };

  // ---- Laser eyes ----------------------------------------------------------------------------
  const lasers = {
    label: 'Laser Eyes',
    duration: 5,
    draw(kit, t) {
      const { ctx, W, H } = kit;
      const firing = within(t, 1.3, 4.3);
      const dim = ease(t / 0.8) - ease((t - 4.3) / 0.6);
      const at = kit.camera({ zoom: 1 + 0.18 * dim, shake: firing ? 0.35 : 0, filter: `brightness(${1 - 0.45 * dim}) contrast(${1 + 0.25 * dim})` });
      const charge = unit((t - 0.4) / 0.9) * (1 - unit((t - 4.3) / 0.4));
      if (charge <= 0) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const side of [-1, 1]) {
        const x = at.x + side * at.s * 0.18;
        const y = at.y - at.s * 0.045;
        if (firing) {
          const tx = x + side * W * 0.35 + Math.sin(t * 2.6) * W * 0.4;
          const ty = H * 1.15;
          for (const [width, colour] of [[0.16, 'rgba(255,0,0,0.35)'], [0.08, 'rgba(255,40,20,0.8)'], [0.028, '#fff2e0']]) {
            limb(ctx, [x, y, (x + tx) / 2, (y + ty) / 2, tx, ty], at.s * width * (0.85 + 0.15 * Math.sin(t * 60)), colour);
          }
        }
        const r = at.s * (0.08 + 0.14 * charge) * (1 + 0.15 * Math.sin(t * 40));
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(255,255,230,1)');
        g.addColorStop(0.35, 'rgba(255,40,20,0.9)');
        g.addColorStop(1, 'rgba(255,0,0,0)');
        oval(ctx, x, y, r, r, g);
      }
      ctx.restore();
      flash(kit, 0.5 * fade(t - 1.3, 0.2));
    },
  };

  // ---- A rain cloud just for you ---------------------------------------------------------------
  const cloud = {
    label: 'Rain Cloud',
    duration: 6,
    draw(kit, t) {
      const { ctx, W, H, face } = kit;
      const gloom = ease(t / 1) - ease((t - 5.2) / 0.8);
      kit.camera({ filter: `saturate(${1 - 0.7 * gloom}) brightness(${1 - 0.28 * gloom})` });
      const s = face.s;
      const x = face.x + Math.sin(t * 1.7) * s * 0.08;
      const y = Math.max(face.y - s * 1.05, s * 0.36);
      const cy = mix(-s, y, ease(t / 0.9) - ease((t - 5.2) / 0.8));
      if (within(t, 1.1, 5.2)) {
        for (let i = 0; i < 70; i++) {
          const dx = (((i * 0.618) % 1) - 0.5) * s * 1.7;
          const fall = (t * (1.7 + (i % 5) * 0.15) + i * 0.137) % 1;
          const dy = cy + s * 0.2 + fall * (H - cy);
          limb(ctx, [x + dx, dy, x + dx - s * 0.01, dy + s * 0.05, x + dx - s * 0.02, dy + s * 0.1], s * 0.012, 'rgba(150,200,255,0.85)');
        }
      }
      const strike = Math.max(fade(t - 2.2, 0.25), fade(t - 3.9, 0.25));
      if (strike > 0) {
        ctx.strokeStyle = '#fff6a0';
        ctx.lineWidth = s * 0.045;
        ctx.lineJoin = 'miter';
        ctx.beginPath();
        ctx.moveTo(x + s * 0.3, cy);
        [[0.12, 0.45], [0.36, 0.5], [0.08, 1.05]].forEach(([px, py]) => ctx.lineTo(x + s * px, cy + s * py));
        ctx.stroke();
      }
      const grey = strike > 0.5 ? '#c9d0dc' : '#59606e';
      for (const [px, py, r] of [[-0.55, 0.06, 0.28], [-0.22, -0.1, 0.38], [0.2, -0.06, 0.34], [0.55, 0.08, 0.25], [0, 0.12, 0.4]]) {
        oval(ctx, x + px * s, cy + py * s, r * s, r * s * 0.72, grey);
      }
      flash(kit, 0.55 * strike * strike);
    },
  };

  // ---- Clone army -------------------------------------------------------------------------------
  const CLONES = [[0.13, 0.7], [0.87, 0.68], [0.2, 0.25], [0.8, 0.24], [0.06, 0.45], [0.94, 0.45], [0.34, 0.84], [0.67, 0.85], [0.37, 0.13], [0.63, 0.12]];

  const clones = {
    label: 'Clone Army',
    duration: 6,
    draw(kit, t) {
      const { W, H, face } = kit;
      kit.camera();
      const base = clamp((0.14 * W) / face.s, 0.35, 0.8);
      CLONES.forEach(([fx, fy], i) => {
        const age = t - 0.4 - i * 0.28;
        const left = 5.3 + i * 0.04 - t;
        if (age < 0 || left < 0) return;
        const pop = ease(age / 0.25) * (1 + 0.35 * fade(age - 0.25, 0.2)) * unit(left / 0.15);
        kit.head(fx * W, fy * H + Math.sin(t * 6 + i) * H * 0.015, base * pop, Math.sin(t * 4 + i * 2) * 0.22);
      });
    },
  };

  // ---- The call goes underwater -------------------------------------------------------------------
  function fish(ctx, x, y, size, colour, way, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(way, 1);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(-size * 0.7, 0);
    ctx.lineTo(-size * 1.35, -size * (0.45 + 0.1 * Math.sin(t * 12)));
    ctx.lineTo(-size * 1.35, size * (0.45 - 0.1 * Math.sin(t * 12)));
    ctx.fill();
    oval(ctx, 0, 0, size, size * 0.6, colour);
    oval(ctx, size * 0.5, -size * 0.12, size * 0.17, size * 0.17, '#fff');
    oval(ctx, size * 0.55, -size * 0.12, size * 0.08, size * 0.08, '#111');
    ctx.restore();
  }

  const underwater = {
    label: 'Under Water',
    duration: 7,
    draw(kit, t) {
      const { ctx, W, H, face } = kit;
      kit.camera();
      const level = ease(t / 1.2) - ease((t - 5.8) / 1.2); // 0 dry, 1 full
      if (level <= 0) return;
      const top = H * (1 - level * 1.08);
      const strip = Math.ceil(H / 40);
      for (let y = Math.max(0, Math.floor(top)); y < H; y += strip) {
        const dx = Math.sin(y * 0.025 + t * 4) * W * 0.008;
        const h = Math.min(strip, H - y);
        ctx.drawImage(ctx.canvas, 0, y, W, h, dx - W * 0.01, y, W * 1.02, h);
      }
      ctx.fillStyle = 'rgba(0,110,170,0.42)';
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let i = 0; i <= 20; i++) ctx.lineTo((i / 20) * W, top + Math.sin(i * 0.9 + t * 5) * H * 0.015);
      ctx.lineTo(W, H);
      ctx.fill();
      const wet = (y) => y > top;
      for (let i = 0; i < 18; i++) {
        const p = (t * 0.55 + i * 0.173) % 1;
        const x = face.x + Math.sin(i * 7 + t * 3) * face.s * 0.18 + (i % 2 ? 1 : -1) * p * face.s * 0.3;
        const y = face.y + face.s * 0.3 - p * (face.y + face.s * 0.4);
        if (!wet(y)) continue;
        ctx.strokeStyle = 'rgba(220,245,255,0.9)';
        ctx.lineWidth = H * 0.004;
        ctx.beginPath();
        ctx.arc(x, y, face.s * (0.02 + 0.045 * p), 0, TAU);
        ctx.stroke();
      }
      [['#ff8a1f', 0.22, 1, 0], ['#ffd92e', 0.72, -1, 0.7], ['#ff4fa3', 0.48, 1, 2.4], ['#7cf05a', 0.86, -1, 1.8]].forEach(([colour, fy, way, delay]) => {
        const p = (t - 0.8 - delay) / 3.6;
        const y = fy * H + Math.sin(t * 3 + delay) * H * 0.04;
        if (p < 0 || p > 1 || !wet(y)) return;
        fish(ctx, way > 0 ? mix(-W * 0.12, W * 1.12, p) : mix(W * 1.12, -W * 0.12, p), y, H * 0.055, colour, way, t);
      });
    },
  };

  // ---- Money rain -----------------------------------------------------------------------------------
  const money = {
    label: 'Money Rain',
    duration: 5.5,
    draw(kit, t) {
      const { ctx, W, H } = kit;
      const at = kit.camera({ filter: 'saturate(1.25) brightness(1.05)' });
      if (within(t, 0.8, 4.6)) {
        for (const side of [-1, 1]) {
          const x = at.x + side * at.s * 0.19;
          const y = at.y - at.s * 0.045;
          const r = at.s * 0.11 * (1 + 0.15 * Math.abs(Math.sin(t * 7)));
          oval(ctx, x, y, r, r, '#ffd84a');
          glyph(kit, '₹', x, y, r * 1.5, '#2c6b2f');
        }
      }
      for (let i = 0; i < 44; i++) {
        const age = t - (i % 22) * 0.13 - (i > 21 ? 0.07 : 0);
        if (age < 0) continue;
        const x = ((i * 0.381) % 1) * W + Math.sin(age * 3 + i) * W * 0.03;
        const y = -H * 0.08 + age * H * (0.42 + (i % 5) * 0.05);
        if (y > H * 1.1) continue;
        const w = H * 0.14;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.sin(age * 2 + i) * 0.8);
        ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(age * 4 + i))); // tumbling
        ctx.fillStyle = '#62c466';
        ctx.fillRect(-w / 2, -w / 4, w, w / 2);
        ctx.strokeStyle = '#2c6b2f';
        ctx.lineWidth = w * 0.035;
        ctx.strokeRect(-w * 0.43, -w * 0.18, w * 0.86, w * 0.36);
        glyph(kit, '₹', 0, 0, w * 0.32, '#1f5223');
        ctx.restore();
      }
    },
  };

  const EFFECTS = { triple, monkey, thug, alien, bighead, lasers, cloud, clones, underwater, money };
  if (typeof module !== 'undefined' && module.exports) module.exports = EFFECTS;
  else root.SaasBahuEffects = EFFECTS;
})(typeof window !== 'undefined' ? window : globalThis);

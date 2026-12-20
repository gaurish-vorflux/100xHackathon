// The picture side: remembers the room behind you, and turns you into dust.
(() => {
  const ns = (globalThis.__thanos ||= {});
  const MASK_WIDTH = 320;
  const MAX_PARTICLES = 20000;

  const canvas = (width, height) => {
    const element = new OffscreenCanvas(width, height);
    return [element, element.getContext('2d', { willReadFrequently: width <= MASK_WIDTH })];
  };

  // Grow the person mask a little so no outline of you is left behind.
  function dilate(mask, width, height, radius) {
    const pass = (input, stepLimit, stride, lines, lineStride) => {
      const output = new Float32Array(input.length);
      for (let line = 0; line < lines; line++) {
        for (let i = 0; i < stepLimit; i++) {
          let best = 0;
          for (let k = Math.max(0, i - radius); k <= Math.min(stepLimit - 1, i + radius); k++) {
            const value = input[line * lineStride + k * stride];
            if (value > best) best = value;
          }
          output[line * lineStride + i * stride] = best;
        }
      }
      return output;
    };
    return pass(pass(mask, width, 1, height, width), height, width, width, 1);
  }

  // Guess never-seen pixels from their surroundings (push-pull fill).
  function fillHoles(rgba, width, height) {
    if (width <= 1 && height <= 1) return;
    const w = Math.ceil(width / 2);
    const h = Math.ceil(height / 2);
    const small = new Uint8ClampedArray(w * h * 4);
    let holes = false;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let r = 0, g = 0, b = 0, n = 0;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const sx = x * 2 + dx, sy = y * 2 + dy;
            if (sx >= width || sy >= height) continue;
            const i = (sy * width + sx) * 4;
            if (rgba[i + 3] < 128) continue;
            r += rgba[i]; g += rgba[i + 1]; b += rgba[i + 2]; n++;
          }
        }
        const o = (y * w + x) * 4;
        if (n) small.set([r / n, g / n, b / n, 255], o);
        else holes = true;
      }
    }
    if (holes) fillHoles(small, w, h);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (rgba[i + 3] >= 128) continue;
        // Blend the four nearest coarse pixels so the fill is smooth, not blocky.
        const fx = Math.min(w - 1, Math.max(0, x / 2 - 0.25)), fy = Math.min(h - 1, Math.max(0, y / 2 - 0.25));
        const x0 = fx | 0, y0 = fy | 0;
        const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
        const tx = fx - x0, ty = fy - y0;
        for (let c = 0; c < 3; c++) {
          const top = small[(y0 * w + x0) * 4 + c] * (1 - tx) + small[(y0 * w + x1) * 4 + c] * tx;
          const bottom = small[(y1 * w + x0) * 4 + c] * (1 - tx) + small[(y1 * w + x1) * 4 + c] * tx;
          rgba[i + c] = top * (1 - ty) + bottom * ty;
        }
        rgba[i + 3] = 255;
      }
    }
  }

  ns.Scene = class {
    constructor(width, height) {
      this.width = width;
      this.height = height;
      this.mw = MASK_WIDTH;
      this.mh = Math.round((MASK_WIDTH * height) / width);
      [this.plate, this.plateCtx] = canvas(width, height); // room pixels seen so far
      [this.backdrop, this.backdropCtx] = canvas(width, height); // plate with holes filled
      [this.layer, this.layerCtx] = canvas(width, height);
      [this.mask, this.maskCtx] = canvas(this.mw, this.mh);
      [this.fill, this.fillCtx] = canvas(this.mw, this.mh);
      [this.sample, this.sampleCtx] = canvas(this.mw, this.mh);
      [this.dust, this.dustCtx] = canvas(this.mw * 2, this.mh * 2);
      this.maskData = this.maskCtx.createImageData(this.mw, this.mh);
      this.dustData = this.dustCtx.createImageData(this.mw * 2, this.mh * 2);
      this.dustPixels = new Uint32Array(this.dustData.data.buffer);
      this.thresholds = this.makeThresholds();
      this.particles = [];
      this.progress = 0;
    }

    // When each cell turns to dust: top right goes first, with a ragged edge.
    makeThresholds() {
      const { mw, mh } = this;
      const values = new Float32Array(mw * mh);
      const clumps = Array.from({ length: (mw / 6 + 2) * (mh / 6 + 2) }, Math.random);
      const perRow = Math.floor(mw / 6 + 2);
      for (let y = 0; y < mh; y++) {
        for (let x = 0; x < mw; x++) {
          const sweep = ((mw - x) / mw) * 0.6 + (y / mh) * 0.4;
          const clump = clumps[Math.floor(y / 6) * perRow + Math.floor(x / 6)] ?? Math.random();
          values[y * mw + x] = Math.min(0.999, sweep * 0.7 + clump * 0.2 + Math.random() * 0.1);
        }
      }
      return values;
    }

    // Remember every pixel that is currently not you.
    learn(source, person) {
      const grown = dilate(person, this.mw, this.mh, 4);
      const data = this.maskData.data;
      for (let i = 0; i < grown.length; i++) data[i * 4 + 3] = grown[i] < 0.2 ? 255 : 0;
      this.maskCtx.putImageData(this.maskData, 0, 0);
      this.cutOut(source);
      this.plateCtx.globalAlpha = 0.6;
      this.plateCtx.drawImage(this.layer, 0, 0);
      this.plateCtx.globalAlpha = 1;
    }

    // You have stepped out: the whole picture is the room.
    capture(source) {
      this.plateCtx.drawImage(source, 0, 0, this.width, this.height);
    }

    cutOut(source) {
      const ctx = this.layerCtx;
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, this.width, this.height);
      ctx.drawImage(source, 0, 0, this.width, this.height);
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(this.mask, 0, 0, this.width, this.height);
      ctx.globalCompositeOperation = 'source-over';
    }

    // Build the empty room once, right before the snap.
    prepare(source) {
      const { mw, mh } = this;
      this.fillCtx.clearRect(0, 0, mw, mh);
      this.fillCtx.drawImage(this.plate, 0, 0, mw, mh);
      let image = this.fillCtx.getImageData(0, 0, mw, mh);
      if (!image.data.some((value, i) => i % 4 === 3 && value >= 128)) {
        this.fillCtx.drawImage(source, 0, 0, mw, mh); // nothing learned yet
        image = this.fillCtx.getImageData(0, 0, mw, mh);
      }
      fillHoles(image.data, mw, mh);
      this.fillCtx.putImageData(image, 0, 0);
      this.backdropCtx.drawImage(this.fill, 0, 0, this.width, this.height);
      this.backdropCtx.drawImage(this.plate, 0, 0);
      this.particles = [];
      this.progress = 0;
    }

    // Draw one frame at the given dissolve amount (0 = all there, 1 = gone).
    draw(ctx, width, height, source, person, progress, dt) {
      const { mw, mh, thresholds } = this;
      const previous = this.progress;
      this.progress = progress;

      if (progress >= 1) {
        ctx.drawImage(this.backdrop, 0, 0, width, height);
      } else {
        const grown = dilate(person, mw, mh, 3);
        const data = this.maskData.data;
        for (let i = 0; i < grown.length; i++) {
          data[i * 4 + 3] = thresholds[i] <= progress ? Math.min(255, grown[i] * 510) : 0;
        }
        this.maskCtx.putImageData(this.maskData, 0, 0);
        this.cutOut(this.backdrop);
        ctx.drawImage(source, 0, 0, width, height);
        ctx.drawImage(this.layer, 0, 0, width, height);
      }

      if (progress > previous) this.spawn(source, person, previous, progress);
      this.drawDust(ctx, width, height, dt);
    }

    spawn(source, person, from, to) {
      const { mw, mh, thresholds, particles } = this;
      this.sampleCtx.drawImage(source, 0, 0, mw, mh);
      const colours = this.sampleCtx.getImageData(0, 0, mw, mh).data;
      for (let i = 0; i < thresholds.length && particles.length < MAX_PARTICLES; i++) {
        const t = thresholds[i];
        if (person[i] < 0.5 || t <= from || t > to || Math.random() < 0.25) continue;
        const life = 0.7 + Math.random() * 1.1;
        particles.push({
          x: (i % mw) * 2, y: Math.floor(i / mw) * 2,
          vx: 30 + Math.random() * 130, vy: -10 - Math.random() * 70,
          r: colours[i * 4], g: colours[i * 4 + 1], b: colours[i * 4 + 2],
          age: 0, life,
        });
      }
    }

    drawDust(ctx, width, height, dt) {
      const w = this.mw * 2, h = this.mh * 2;
      const pixels = this.dustPixels;
      pixels.fill(0);
      let alive = 0;
      for (const p of this.particles) {
        p.age += dt;
        if (p.age >= p.life) continue;
        p.vx += (Math.random() - 0.3) * 260 * dt;
        p.vy += (Math.random() - 0.55) * 200 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        this.particles[alive++] = p;
        const x = p.x | 0, y = p.y | 0;
        if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) continue;
        const k = p.age / p.life;
        const ash = Math.min(1, k * 1.6); // colour fades towards rusty ash
        const r = p.r + (120 - p.r) * ash, g = p.g + (78 - p.g) * ash, b = p.b + (55 - p.b) * ash;
        const colour = ((255 * (1 - k * k)) << 24) | (b << 16) | (g << 8) | r;
        const o = y * w + x;
        pixels[o] = colour;
        if (k < 0.5) pixels[o + 1] = pixels[o + w] = pixels[o + w + 1] = colour;
      }
      this.particles.length = alive;
      if (!alive) return;
      this.dustCtx.putImageData(this.dustData, 0, 0);
      ctx.drawImage(this.dust, 0, 0, width, height);
    }
  };
})();

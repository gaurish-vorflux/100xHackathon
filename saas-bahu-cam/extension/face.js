// Face detection with the pico method (Markus et al., MIT): a cascade of tiny decision trees
// that compare pairs of pixels. The trained cascade is in facedata.js.
(function (root) {
  'use strict';
  if (root.SaasBahuFace) return;

  function unpack(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const depth = view.getInt32(8, true);
    const trees = view.getInt32(12, true);
    const leaves = 1 << depth;
    const codes = new Int8Array(trees * leaves * 4);
    const predictions = new Float32Array(trees * leaves);
    const thresholds = new Float32Array(trees);
    let p = 16;
    for (let t = 0; t < trees; t++) {
      // The first of the four codes of each tree is unused, so it stays zero.
      codes.set(new Int8Array(bytes.buffer, bytes.byteOffset + p, leaves * 4 - 4), t * leaves * 4 + 4);
      p += leaves * 4 - 4;
      for (let i = 0; i < leaves; i++, p += 4) predictions[t * leaves + i] = view.getFloat32(p, true);
      thresholds[t] = view.getFloat32(p, true);
      p += 4;
    }

    // Score of the square of side s centred on row r, column c; negative means "not a face".
    return function score(r, c, s, gray, width) {
      const row = r * 256;
      const col = c * 256;
      let total = 0;
      for (let t = 0; t < trees; t++) {
        const base = t * leaves * 4;
        let index = 1;
        for (let d = 0; d < depth; d++) {
          const k = base + 4 * index;
          const a = gray[((row + codes[k] * s) >> 8) * width + ((col + codes[k + 1] * s) >> 8)];
          const b = gray[((row + codes[k + 2] * s) >> 8) * width + ((col + codes[k + 3] * s) >> 8)];
          index = 2 * index + (a <= b ? 1 : 0);
        }
        total += predictions[t * leaves + index - leaves];
        if (total <= thresholds[t]) return -1;
      }
      return total - thresholds[trees - 1];
    };
  }

  function overlap(a, b) {
    const h = Math.max(0, Math.min(a.r + a.s / 2, b.r + b.s / 2) - Math.max(a.r - a.s / 2, b.r - b.s / 2));
    const w = Math.max(0, Math.min(a.c + a.s / 2, b.c + b.s / 2) - Math.max(a.c - a.s / 2, b.c - b.s / 2));
    return (h * w) / (a.s * a.s + b.s * b.s - h * w);
  }

  // Returns faces as {x, y, size, score}: centre and width as fractions of the picture.
  function detect(score, rgba, width, height) {
    const gray = new Uint8Array(width * height);
    for (let i = 0; i < gray.length; i++) gray[i] = (rgba[4 * i] * 2 + rgba[4 * i + 1] * 7 + rgba[4 * i + 2]) / 10;
    const hits = [];
    for (let s = height * 0.18; s <= height * 0.95; s *= 1.12) {
      const size = Math.round(s);
      const step = Math.max(1, Math.round(size * 0.08));
      const half = (size >> 1) + 1;
      for (let r = half; r <= height - half; r += step) {
        for (let c = half; c <= width - half; c += step) {
          const q = score(r, c, size, gray, width);
          if (q > 0) hits.push({ r, c, s: size, q });
        }
      }
    }
    // Merge the overlapping squares that all found the same face.
    hits.sort((a, b) => b.q - a.q);
    const used = new Array(hits.length).fill(false);
    const faces = [];
    for (let i = 0; i < hits.length; i++) {
      if (used[i]) continue;
      let r = 0;
      let c = 0;
      let s = 0;
      let q = 0;
      let n = 0;
      for (let j = i; j < hits.length; j++) {
        if (used[j] || overlap(hits[i], hits[j]) <= 0.2) continue;
        used[j] = true;
        r += hits[j].r;
        c += hits[j].c;
        s += hits[j].s;
        q += hits[j].q;
        n++;
      }
      faces.push({ x: c / n / width, y: r / n / height, size: s / n / width, score: q });
    }
    return faces.sort((a, b) => b.score - a.score);
  }

  let cascade = null;
  // The most confident face, or null.
  function find(rgba, width, height) {
    if (!cascade) {
      const data = root.SaasBahuFaceData;
      if (!data) return null;
      cascade = unpack(Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0)));
    }
    const best = detect(cascade, rgba, width, height)[0];
    return best && best.score > 12 ? best : null;
  }

  const api = { find, unpack, detect };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SaasBahuFace = api;
})(typeof window !== 'undefined' ? window : globalThis);

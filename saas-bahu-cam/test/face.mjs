// A drawn face the detector accepts, so tests need no photo of a person.
export function drawFace(W, H, cx, cy, size) {
  const gray = new Float32Array(W * H).fill(105);
  const s = size;
  const oval = (dx, dy, rx, ry, value, soft = 0.25) => {
    for (let y = Math.max(0, Math.floor(cy + dy * s - ry * s * 1.4)); y < Math.min(H, cy + dy * s + ry * s * 1.4); y++) {
      for (let x = Math.max(0, Math.floor(cx + dx * s - rx * s * 1.4)); x < Math.min(W, cx + dx * s + rx * s * 1.4); x++) {
        const d = Math.hypot((x - cx - dx * s) / (rx * s), (y - cy - dy * s) / (ry * s));
        const a = Math.max(0, Math.min(1, (1 + soft - d) / (2 * soft)));
        gray[y * W + x] = gray[y * W + x] * (1 - a) + value * a;
      }
    }
  };
  oval(0, -0.08, 0.5, 0.66, 40, 0.1); // hair
  oval(0, 0.04, 0.43, 0.6, 165, 0.1); // skin
  oval(0, -0.27, 0.3, 0.13, 180, 0.5); // forehead
  for (const side of [-1, 1]) {
    oval(side * 0.18, -0.08, 0.14, 0.09, 105, 0.5); // eye socket
    oval(side * 0.18, -0.15, 0.13, 0.025, 55); // eyebrow
    oval(side * 0.18, -0.07, 0.07, 0.033, 45); // eye
    oval(side * 0.23, 0.13, 0.11, 0.1, 185, 0.6); // cheek
  }
  oval(0, 0.04, 0.045, 0.17, 190, 0.5); // nose bridge
  oval(0, 0.19, 0.11, 0.035, 110, 0.4); // under the nose
  oval(0, 0.33, 0.16, 0.045, 80, 0.3); // mouth
  oval(0, 0.47, 0.14, 0.07, 175, 0.5); // chin
  return gray;
}

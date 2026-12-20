const test = require('node:test');
const assert = require('node:assert');
require('../extension/src/gesture.js');

// Wrist at the bottom, middle knuckle 0.2 above it (that is one "hand size").
function hand({ thumbTip, middleTip }) {
  const points = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.8 }));
  points[1] = { x: 0.46, y: 0.75 };
  points[2] = { x: 0.43, y: 0.70 };
  points[9] = { x: 0.5, y: 0.6 };
  points[4] = thumbTip;
  points[12] = middleTip;
  return points;
}
const pinch = hand({ thumbTip: { x: 0.45, y: 0.56 }, middleTip: { x: 0.47, y: 0.55 } });
const snapped = hand({ thumbTip: { x: 0.42, y: 0.55 }, middleTip: { x: 0.46, y: 0.70 } });
const open = hand({ thumbTip: { x: 0.33, y: 0.62 }, middleTip: { x: 0.5, y: 0.38 } });
const fist = hand({ thumbTip: { x: 0.47, y: 0.68 }, middleTip: { x: 0.49, y: 0.69 } });

function play(frames, step = 80) {
  const detect = globalThis.__thanos.createSnapDetector();
  return frames.filter((frame, i) => detect('Right', frame, 16 / 9, i * step).snapped).length;
}

test('held pinch then snap fires once', () => assert.equal(play([pinch, pinch, pinch, snapped, snapped]), 1));
test('a blurred frame in between still fires', () => assert.equal(play([pinch, pinch, pinch, open, snapped], 100), 1));
test('opening the hand does not fire', () => assert.equal(play([pinch, pinch, pinch, open, open]), 0));
test('a fist alone does not fire', () => assert.equal(play([open, fist, fist, fist]), 0));
test('brushing past the pinch does not fire', () => assert.equal(play([open, pinch, snapped]), 0));
test('a snap long after the pinch does not fire', () => assert.equal(play([pinch, pinch, pinch, open, open, open, snapped], 250), 0));

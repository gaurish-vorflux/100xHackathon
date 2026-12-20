// Finger-snap detection from MediaPipe hand landmarks.
// A snap is: thumb and middle fingertip pressed together ("armed"),
// then, shortly after, the middle fingertip lands at the base of the thumb.
(() => {
  const ns = (globalThis.__thanos ||= {});

  ns.createSnapDetector = ({ holdMs = 100, windowMs = 700 } = {}) => {
    const hands = new Map();

    return (key, landmarks, aspect, now) => {
      const dist = (a, b) => Math.hypot((landmarks[a].x - landmarks[b].x) * aspect, landmarks[a].y - landmarks[b].y);
      const size = dist(0, 9) || 1e-6; // wrist to middle knuckle
      const pinch = dist(4, 12) / size;
      const reach = dist(12, 0) / size; // small for a closed fist
      const toThumbBase = Math.min(dist(12, 1), dist(12, 2)) / size;

      const hand = hands.get(key) || { since: null, last: -Infinity, ready: false };
      hands.set(key, hand);

      if (pinch < 0.35 && reach > 1.05) {
        if (hand.since === null || now - hand.last > 300) hand.since = now;
        hand.last = now;
        if (now - hand.since >= holdMs) hand.ready = true;
        return { armed: hand.ready, snapped: false };
      }

      const recent = hand.ready && now - hand.last <= windowMs;
      const snapped = recent && pinch > 0.5 && toThumbBase < 0.8;
      if (snapped || !recent) {
        hand.ready = false;
        hand.since = null;
      }
      return { armed: hand.ready, snapped };
    };
  };
})();

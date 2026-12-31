// Same static pose rules as astral-sigil/src/hand.ts. Unlike combat, accept either hand.
import { describeHand } from '../hands.js?v=2';
const clamp = (x) => Math.max(0, Math.min(1, x));
const fingers = [8, 12, 16, 20];
export function classify(points, aspect, previous = '') {
  const { open, palm, scale, openness } = describeHand(points, aspect);
  const d = (i, j) => {
    const p = points[i],
      q = points[j];
    return Math.hypot((p.x - q.x) * aspect, p.y - q.y, (p.z - q.z) * aspect * 0.52);
  };
  const size = Math.max(0.015, scale, d(5, 17) * 0.94);
  const cos = (a, b, c) => {
    const u = d(a, b),
      v = d(b, c);
    return (u * u + v * v - d(a, c) ** 2) / Math.max(0.00001, 2 * u * v);
  };
  const ext = fingers.map((t, i) => {
    const wasUp =
      previous === '张掌' || (previous === '双指' && i < 2) || (previous === '单指' && i === 0);
    // Use distinct enter and exit thresholds for curled fingers.
    const extension = Math.max(open[i], clamp((d(t, 0) / Math.max(d(t - 2, 0), 0.01) - 0.89) / 0.57));
    return extension > (wasUp ? 0.32 : 0.42) && cos(t - 3, t - 2, t) < (wasUp ? -0.4 : -0.55);
  });
  const [idx, mid, ring, pinky] = ext;
  const span =
    (Math.abs(
      (points[5].x - points[0].x) * (points[17].y - points[0].y) -
        (points[17].x - points[0].x) * (points[5].y - points[0].y),
    ) *
      aspect) /
    (size * size);
  const thumb = d(4, 5) / size,
    reach = d(4, 17) / size,
    tipGap = d(4, 8) / size;
  const spread = previous === '张掌';
  let kind = '过渡';
  if (
    tipGap < (previous === '捏合' ? 0.385 : 0.285) &&
    [mid, ring, pinky].filter(Boolean).length >= 2 &&
    d(4, 0) > size * 0.84
  )
    kind = '捏合';
  else if (
    !idx &&
    !mid &&
    !ring &&
    !pinky &&
    !(thumb > 0.6 && reach > 1.12) &&
    fingers.every((t) => d(t, 0) < size * 1.38)
  )
    kind = '握拳';
  else if (
    idx &&
    mid &&
    ring &&
    pinky &&
    thumb > (spread ? 0.35 : 0.46) &&
    reach > (spread ? 0.86 : 0.97) &&
    span > 0.105
  )
    kind = '张掌';
  else if (idx && mid && !ring && !pinky && d(8, 12) > (previous === '双指' ? 0.245 : 0.305) * size)
    kind = '双指';
  else if (idx && !mid && !ring && !pinky) kind = '单指';
  return { kind, open, openness, palm, tipGap };
}

// Only count inference results, never animation frames.
export function createReader() {
  let stable, candidate, count, since, last;
  function clear() {
    stable = candidate = '';
    count = 0;
    last = -Infinity;
  }
  clear();
  return {
    clear,
    read(points, aspect, time) {
      if (time - last > 350) clear();
      last = time;
      const sample = classify(points, aspect, stable);
      if (candidate !== sample.kind) {
        candidate = sample.kind;
        count = 0;
        since = time;
      }
      const confirmed = ++count >= 3 && time - since >= 100;
      if (confirmed) stable = candidate;
      return { ...sample, stable: confirmed ? stable : '' };
    },
  };
}

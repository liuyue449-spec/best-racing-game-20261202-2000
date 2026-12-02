// Sunset Ridge track: a closed loop built from a Catmull-Rom spline through
// hand-placed control points. The spline is sampled densely once; every car
// locates itself by the nearest sample, which gives progress along the lap,
// lateral offset from the centre line and the curvature ahead.

export const TRACK_WIDTH = 150;
export const LAP_COUNT = 3;

// Control points of the ridge loop (world units, y down). The shape is the
// track's identity: a long start straight, a hairpin at the far end, an
// S-bend through the middle and a fast downhill sweeper back to the line.
const CONTROL = [
  [320, 880], [520, 520], [900, 320], [1380, 270], [1830, 330],
  [2190, 500], [2340, 820], [2240, 1150], [1900, 1330], [1620, 1480],
  [1300, 1640], [960, 1580], [700, 1380], [460, 1220],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function buildSamples() {
  const pts = [];
  const n = CONTROL.length;
  const per = 90; // samples per segment: dense enough for smooth steering
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      pts.push({
        x: catmullRom(p0[0], p1[0], p2[0], p3[0], t),
        y: catmullRom(p0[1], p1[1], p2[1], p3[1], t),
      });
    }
  }
  // Cumulative distance and heading per sample.
  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    a.dist = total;
    a.angle = Math.atan2(dy, dx);
    total += Math.hypot(dx, dy);
  }
  return { points: pts, total };
}

const built = buildSamples();
export const TRACK_POINTS = built.points;
export const TRACK_LENGTH = built.total;
export const SAMPLE_COUNT = built.points.length;

// World bounds, for the grass backdrop and the minimap.
export const WORLD = { x: 120, y: 90, w: 2440, h: 1760 };

export function sampleAt(distance) {
  const d = ((distance % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  // Binary search on the cumulative distance.
  let lo = 0;
  let hi = SAMPLE_COUNT - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (TRACK_POINTS[mid].dist <= d) lo = mid;
    else hi = mid - 1;
  }
  return { point: TRACK_POINTS[lo], index: lo };
}

// Nearest sample to (x, y), searching a window around a previous index so
// the lookup stays cheap while a car moves. Falls back to a full scan when
// the window finds nothing close (teleports, race start).
export function nearestSample(x, y, hintIndex) {
  const pts = TRACK_POINTS;
  const window = 60;
  let best = -1;
  let bestD = Infinity;
  const scan = (i) => {
    const p = pts[i];
    const dx = p.x - x;
    const dy = p.y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  };
  if (Number.isFinite(hintIndex)) {
    for (let k = -window; k <= window; k++) {
      scan((hintIndex + k + SAMPLE_COUNT) % SAMPLE_COUNT);
    }
    if (bestD < 120 * 120) return { point: pts[best], index: best, dist: Math.sqrt(bestD) };
  }
  for (let i = 0; i < SAMPLE_COUNT; i++) scan(i);
  return { point: pts[best], index: best, dist: Math.sqrt(bestD) };
}

// Lateral offset from the centre line: positive is to the left of travel.
export function lateralOffset(x, y, sample) {
  const dx = x - sample.point.x;
  const dy = y - sample.point.y;
  const nx = -Math.sin(sample.point.angle);
  const ny = Math.cos(sample.point.angle);
  return dx * nx + dy * ny;
}

// Curvature ahead of a distance, as the angle change over a look-ahead
// stretch: AI braking reads this to slow for corners before it reaches them.
export function curvatureAhead(distance, lookAhead) {
  const a = sampleAt(distance + lookAhead * 0.4).point.angle;
  const b = sampleAt(distance + lookAhead).point.angle;
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff) / lookAhead;
}

// Grid slot for a car: `slot` 0..3, two rows of two, just behind the line.
export function gridSlot(slot) {
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const back = 46 + row * 52;
  const side = col === 0 ? -34 : 34;
  const s = sampleAt(-back);
  const nx = -Math.sin(s.point.angle);
  const ny = Math.cos(s.point.angle);
  return {
    x: s.point.x + nx * side,
    y: s.point.y + ny * side,
    angle: s.point.angle,
  };
}

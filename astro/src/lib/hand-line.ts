// Hand-drawn lines for SVG, made at build time. Every wobble comes from a seed, so a line looks
// drawn by hand yet renders the same on every visit (and in every screenshot).
//
//   handLine(points, seed)       a pencil stroke through the points, uneven, with a small
//                                overshoot at the ends
//   handLoop(cx, cy, rx, ry, seed) a ring drawn in one go: it starts, runs round and overlaps
//   swirl(cx, cy, r, turns, seed)  a loose spiral, like a contour whorl or a doodle
//   wander(points, seed)         a route between stops that bulges, drifts and loops once

export type Point = readonly [number, number];

/** A small fast seeded generator (mulberry32): the same seed gives the same numbers. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (value: number): string => {
  const text = (Math.round(value * 10) / 10).toFixed(1);
  return text.endsWith(".0") ? text.slice(0, -2) : text;
};

/** A smooth path through the points: quadratic curves bending at each point, through the
 * midpoints between them. */
function smooth(points: readonly Point[]): string {
  const [first, ...rest] = points;
  if (first === undefined) return "";
  if (rest.length === 0) return `M${round(first[0])} ${round(first[1])}`;
  let d = `M${round(first[0])} ${round(first[1])}`;
  for (let i = 0; i < rest.length - 1; i++) {
    const [x, y] = rest[i] ?? first;
    const [nx, ny] = rest[i + 1] ?? first;
    d += `Q${round(x)} ${round(y)} ${round((x + nx) / 2)} ${round((y + ny) / 2)}`;
  }
  const last = rest.at(-1) ?? first;
  return `${d}L${round(last[0])} ${round(last[1])}`;
}

interface LineOptions {
  /** How far the line strays from true, in user units. */
  readonly wobble?: number;
  /** Roughly how often it bends, in user units between bends. */
  readonly step?: number;
  /** How far past the ends the pencil runs. */
  readonly overshoot?: number;
}

/** A pencil stroke through the points. */
export function handLine(points: readonly Point[], seed: number, options: LineOptions = {}): string {
  const { wobble = 1.2, step = 40, overshoot = 1.5 } = options;
  const random = seeded(seed);
  const jitter = (): number => (random() - 0.5) * 2 * wobble;
  const out: Point[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, ay] = points[i] ?? [0, 0];
    const [bx, by] = points[i + 1] ?? [0, 0];
    const length = Math.hypot(bx - ax, by - ay);
    const parts = Math.max(1, Math.round(length / step));
    const [ux, uy] = length === 0 ? [0, 0] : [(bx - ax) / length, (by - ay) / length];
    // the first point runs back past the start; the inner ones stray sideways
    if (i === 0) out.push([ax - ux * overshoot * random(), ay - uy * overshoot * random()]);
    for (let p = 1; p <= parts; p++) {
      const t = p / parts;
      const last = i === points.length - 2 && p === parts;
      const run = last ? overshoot * random() : 0;
      out.push([
        ax + (bx - ax) * t + ux * run + (last ? 0 : -uy * jitter()),
        ay + (by - ay) * t + uy * run + (last ? 0 : ux * jitter()),
      ]);
    }
  }
  return smooth(out);
}

/** A ring drawn in one go: it starts at a slant, runs round unevenly and overlaps its start. */
export function handLoop(cx: number, cy: number, rx: number, ry: number, seed: number, wobble = 0.08): string {
  const random = seeded(seed);
  const start = random() * Math.PI * 2;
  const sweep = Math.PI * 2 * (1.08 + random() * 0.1);
  const steps = 14;
  const points: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = start + (sweep * i) / steps;
    const k = 1 + (random() - 0.5) * 2 * wobble;
    points.push([cx + Math.cos(angle) * rx * k, cy + Math.sin(angle) * ry * k]);
  }
  return smooth(points);
}

/** A loose spiral from the centre out. */
export function swirl(cx: number, cy: number, r: number, turns: number, seed: number): string {
  const random = seeded(seed);
  const start = random() * Math.PI * 2;
  const steps = Math.max(8, Math.round(turns * 12));
  const points: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = start + t * turns * Math.PI * 2;
    const radius = r * t * (0.9 + random() * 0.2);
    points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]);
  }
  return smooth(points);
}

/** A route between stops, like a footpath on a map: it bulges to one side, drifts back, and
 * somewhere along the way loops once before going on. */
export function wander(stops: readonly Point[], seed: number, bulge = 0.35): string {
  const random = seeded(seed);
  const loopAt = Math.floor(random() * Math.max(1, stops.length - 1));
  const points: Point[] = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const [ax, ay] = stops[i] ?? [0, 0];
    const [bx, by] = stops[i + 1] ?? [0, 0];
    const length = Math.hypot(bx - ax, by - ay);
    const [nx, ny] = length === 0 ? [0, 0] : [-(by - ay) / length, (bx - ax) / length];
    const side = random() < 0.5 ? -1 : 1;
    points.push([ax, ay]);
    for (const t of [0.25, 0.5, 0.75]) {
      const swing = Math.sin(t * Math.PI) * length * bulge * side * (0.6 + random() * 0.6);
      const [px, py]: Point = [ax + (bx - ax) * t + nx * swing, ay + (by - ay) * t + ny * swing];
      if (i === loopAt && t === 0.5) {
        // a small loop, as where a path goes round a pond
        const r = Math.min(18, length * 0.08);
        for (let a = 0; a < 7; a++) {
          const angle = (a / 6) * Math.PI * 2;
          points.push([
            px + nx * r * (1 - Math.cos(angle)) + Math.sin(angle) * r * (ny === 0 ? 1 : -ny),
            py + ny * r * (1 - Math.cos(angle)) + Math.sin(angle) * r * nx,
          ]);
        }
      } else {
        points.push([px, py]);
      }
    }
  }
  const last = stops.at(-1);
  if (last !== undefined) points.push(last);
  return smooth(points);
}

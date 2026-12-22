// Where the reading atlas sets down each place's covers: beside its ring where there is room,
// and a little way off on a pencil tie where places crowd (western Europe, Bengal), so that no
// cover hides another cover, a ring or a label. Worked out at build time, in map units; the same
// places always give the same layout.

/** One cover's size, in map units: covers scale with the map (reading.css, --stamp). */
export const STAMP_WIDTH = 14.4;
const STAMP_HEIGHT = STAMP_WIDTH * 1.5;
const COVER_GAP = 1.4;
/** Clear paper kept round every stamp; it takes up the few degrees each is turned by. */
const MARGIN = 1.2;
const RING = 6.5;

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface StampPlace {
  readonly x: number;
  readonly y: number;
  readonly books: readonly unknown[];
}

interface Surroundings {
  readonly width: number;
  readonly height: number;
  /** Nothing may be set down on these: labels, the pin, the compass. */
  readonly keepClear: readonly Box[];
  /** A framed inset: places outside it stay outside; those inside may leave, not straddle. */
  readonly inset: Box;
}

export interface Stamp extends Box {
  /** The pencil tie from ring to stamp, when the stamp stands off. */
  readonly tie?: string;
}

interface Tie {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly gap: number;
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

const clampTo = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

export function overlaps(a: Box, b: Box, margin = 0): boolean {
  return (
    a.x < b.x + b.width + margin &&
    b.x < a.x + a.width + margin &&
    a.y < b.y + b.height + margin &&
    b.y < a.y + a.height + margin
  );
}

const contains = (outer: Box, x: number, y: number): boolean =>
  x >= outer.x && x <= outer.x + outer.width && y >= outer.y && y <= outer.y + outer.height;

const ringBox = ({ x, y }: StampPlace): Box => ({ x: x - RING, y: y - RING, width: RING * 2, height: RING * 2 });

function tieTo(place: StampPlace, box: Box): Tie {
  const x = clampTo(place.x, box.x, box.x + box.width);
  const y = clampTo(place.y, box.y, box.y + box.height);
  const length = Math.max(0.01, Math.hypot(x - place.x, y - place.y));
  return {
    from: [place.x + ((x - place.x) / length) * RING, place.y + ((y - place.y) / length) * RING],
    to: [x, y],
    gap: Math.max(0, length - RING),
  };
}

/** Whether a tie runs over a box, sampled along its length. */
function crosses(tie: Tie, box: Box): boolean {
  if (tie.gap < 2) return false;
  for (let i = 1; i < 12; i++) {
    const t = i / 12;
    if (contains(box, tie.from[0] + (tie.to[0] - tie.from[0]) * t, tie.from[1] + (tie.to[1] - tie.from[1]) * t)) {
      return true;
    }
  }
  return false;
}

/** The boxes a place's covers could take: rings of positions, further and further out. */
function candidates(place: StampPlace): Box[] {
  const count = place.books.length;
  const width = count * STAMP_WIDTH + (count - 1) * COVER_GAP;
  const out: Box[] = [];
  for (let gap = 0; gap <= 80; gap += 4) {
    for (let turn = 0; turn < 24; turn++) {
      const angle = (turn / 24) * Math.PI * 2;
      out.push({
        x: round1(place.x + Math.cos(angle) * (RING + MARGIN + gap + width / 2) - width / 2),
        y: round1(place.y + Math.sin(angle) * (RING + MARGIN + gap + STAMP_HEIGHT / 2) - STAMP_HEIGHT / 2),
        width: round1(width),
        height: STAMP_HEIGHT,
      });
    }
  }
  return out;
}

const COLLISION = 1000;

/** One stamp for each place, in the same order. */
export function placeStamps(places: readonly StampPlace[], around: Surroundings): Stamp[] {
  const rings = places.map(ringBox);
  const { inset } = around;

  const options = places.map((place) => {
    const inInset = contains(inset, place.x, place.y);
    return candidates(place).flatMap((box) => {
      const { x, y, width, height } = box;
      if (x < 2 || y < 2 || x + width > around.width - 2 || y + height > around.height - 2) return [];
      const tie = tieTo(place, box);
      let cost = tie.gap;
      for (const ring of rings) if (overlaps(box, ring)) cost += COLLISION;
      for (const clear of around.keepClear) {
        if (overlaps(box, clear, MARGIN)) cost += COLLISION;
        if (crosses(tie, clear)) cost += 40;
      }
      const within = contains(inset, x, y) && contains(inset, x + width, y + height);
      if (overlaps(box, inset, MARGIN) && !(inInset && within)) cost += COLLISION;
      return [{ box, tie, cost }];
    });
  });

  const chosen = options.map((option) => option.toSorted((a, b) => a.cost - b.cost)[0]);
  // each place in turn takes its best spot given the others, until nothing moves
  for (let sweep = 0; sweep < 12; sweep++) {
    let moved = false;
    for (const [index, option] of options.entries()) {
      let best = chosen[index];
      let bestCost = Infinity;
      for (const candidate of option) {
        let cost = candidate.cost;
        for (const [other, taken] of chosen.entries()) {
          if (other === index || taken === undefined) continue;
          if (cost >= bestCost) break;
          if (overlaps(candidate.box, taken.box, MARGIN)) cost += COLLISION;
          if (crosses(candidate.tie, taken.box) || crosses(taken.tie, candidate.box)) cost += 60;
        }
        if (cost < bestCost) [best, bestCost] = [candidate, cost];
      }
      if (best !== chosen[index]) {
        chosen[index] = best;
        moved = true;
      }
    }
    if (!moved) break;
  }

  return chosen.map((choice, index): Stamp => {
    if (choice === undefined) throw new Error(`atlas: no room on the map for place ${String(index)}`);
    const { box, tie } = choice;
    if (tie.gap < 2) return box;
    const [from, to] = [tie.from.map(round1), tie.to.map(round1)];
    return { ...box, tie: `M${from.join(" ")}L${to.join(" ")}` };
  });
}

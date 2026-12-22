// A book standing on a shelf, in pen: seen a little from above and to one side, so the rounded
// spine, the pages between the boards and a strip of the front cover all show. For the reading
// page's "how long" chart, where the spine's width is the data. Path data only; the pens are
// reading-charts.css's.

import { handLine, seeded, type Point } from "./hand-line.ts";

interface ShelfBook {
  /** Outlines, in the chart's own pen. */
  readonly ink: string;
  /** Pages, bands and shading, in a finer one. */
  readonly fine: string;
  /** The middle of the spine's lettering. */
  readonly titleY: number;
}

const at = (value: number): string => String(Math.round(value * 10) / 10);

/** How far the cover runs back, across and up. */
export const BOOK_DEPTH: Point = [21, 11];

/** @param x0 the spine's left edge @param shelf the line it stands on @param seed picks binding and waver */
export function shelfBook(x0: number, width: number, height: number, shelf: number, seed: number): ShelfBook {
  const random = seeded(seed);
  const [dx, dy] = BOOK_DEPTH;
  const x1 = x0 + width;
  // a rounded spine seen from above: every line across it sags a little, more on a thick book
  const sag = Math.min(5, 1.2 + width * 0.08);
  // the middle of the spine is nearest, so it touches the line; its edges stand just behind
  const base = shelf - sag;
  const top = base - height;
  const line = (points: readonly Point[]): string =>
    handLine(points, Math.floor(random() * 1e6), { wobble: 0.35, step: 45, overshoot: 0 });
  const across = (y: number, from = x0, to = x1): string => {
    const bend = sag * ((to - from) / width);
    return `M${at(from)} ${at(y)}Q${at((from + to) / 2)} ${at(y + bend * 2)} ${at(to)} ${at(y)}`;
  };

  const ink = [
    line([[x0, top], [x0, base]]),
    line([[x1, top], [x1, base]]),
    across(top),
    across(base),
    // the front board, running back from the spine's edge
    line([[x1, top], [x1 + dx, top - dy]]),
    line([[x1 + dx, top - dy], [x1 + dx, base - dy]]),
    line([[x1 + dx, base - dy], [x1, base]]),
    // the back board's far edge, and the head of the book closing between the two
    line([[x0, top], [x0 + dx, top - dy]]),
    line([[x0 + dx, top - dy], [x1 + dx, top - dy]]),
  ];

  const fine: string[] = [];
  // the pages, edge on, set in a little from the boards
  const leaves = Math.max(2, Math.round(width / 5));
  for (let i = 1; i <= leaves; i++) {
    const t = i / (leaves + 1);
    const x = x0 + width * t;
    const dip = sag * 4 * t * (1 - t);
    fine.push(line([[x + 3, top + dip * 0.7 - 1.6], [x + dx - 1.4, top - dy + 0.8]]));
  }
  // the groove where the front board hinges
  fine.push(line([[x1 + 4, top - 2.1], [x1 + 4, base - 2.1]]));
  // the spine turns away from the light: short strokes down its far side
  const reach = Math.min(9, width * 0.2);
  for (let y = top + 7; y < base - 5; y += 4.2) {
    const length = reach * (0.55 + random() * 0.45);
    fine.push(`M${at(x1 - 1)} ${at(y)}L${at(x1 - 1 - length)} ${at(y + length * 0.55)}`);
  }

  let titleY = (top + base) / 2 - 5;
  const binding = seed % 4;
  if (binding === 0) {
    // cloth: a double rule at head and foot
    for (const y of [top + 11, top + 14.5, base - 18, base - 14.5]) fine.push(across(y));
  } else if (binding === 1) {
    // leather: raised cords, the lettering between two of them
    for (const y of [top + 14, top + 30, base - 42, base - 25]) fine.push(across(y), across(y + 3));
    titleY = (top + base) / 2 - 4;
  } else if (binding === 2) {
    // a label pasted on
    const [l, r] = [x0 + width * 0.16, x1 - Math.max(reach, width * 0.16)];
    fine.push(across(top + 18, l, r), across(base - 36, l, r), line([[l, top + 18], [l, base - 36]]), line([[r, top + 18], [r, base - 36]]));
    titleY = (top + base) / 2 - 9 + sag * 0.5;
  } else {
    // a paperback: one band near the foot
    fine.push(across(base - 28));
  }
  // the publisher's mark
  if (width > 24) {
    const [cx, y, r] = [x0 + width / 2 - 1, base - 8 + sag * 0.6, 2.4];
    if (binding !== 1) fine.push(`M${at(cx - r)} ${at(y)}L${at(cx)} ${at(y - r * 1.4)}L${at(cx + r)} ${at(y)}L${at(cx)} ${at(y + r * 1.4)}Z`);
  }
  return { ink: ink.join(""), fine: fine.join(""), titleY };
}

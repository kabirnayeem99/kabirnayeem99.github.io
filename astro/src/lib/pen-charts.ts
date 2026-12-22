// The reading page's calendars and rating dial, in pen like the books on its shelf
// (shelf-book.ts): uneven outlines, fine hatching, no flat colour. Path data only; the pens are
// reading-charts.css's.

import { handLine, handLoop, seeded, type Point } from "./hand-line.ts";

interface Drawing {
  /** Outlines, in the chart's own pen. */
  readonly ink: string;
  /** Pages and shading, in a finer one. */
  readonly fine: string;
}

const at = (value: number): string => String(Math.round(value * 10) / 10);

/** The calendar's box, in its own units. */
export const CALENDAR = { width: 110, height: 132, label: 31, count: 78 } as const;

/** A tear-off calendar on its rings, a corner of the top sheet lifting. @param depth how much of
 * the block is left under the sheet, 0 to 1 */
export function tearOffCalendar(depth: number, seed: number): Drawing {
  const random = seeded(seed);
  const line = (points: readonly Point[], wobble = 0.5): string =>
    handLine(points, Math.floor(random() * 1e6), { wobble, step: 34, overshoot: 0.8 });
  const [left, right, top, rule, foot] = [4, 106, 9, 40, 97];
  const curl = 13 + random() * 4;
  const sheets = Math.max(1, Math.round(depth * 9));
  const end = foot + sheets * 3;

  const ink = [
    line([
      [left, top],
      [right, top],
    ]),
    line([
      [left, top],
      [left, foot],
    ]),
    line([
      [right, top],
      [right, foot - curl],
    ]),
    line([
      [left, rule],
      [right, rule],
    ]),
    line([
      [left, foot],
      [right - curl, foot],
    ]),
    // the lifted corner, folded back over the sheet
    `M${at(right)} ${at(foot - curl)}Q${at(right - curl * 0.35)} ${at(foot - curl * 0.35)} ${at(right - curl)} ${at(foot)}`,
    `M${at(right)} ${at(foot - curl)}Q${at(right - curl * 0.7)} ${at(foot - curl * 1.05)} ${at(right - curl)} ${at(foot)}`,
    // the block under it
    line(
      [
        [left + 3, foot + 1],
        [left + 3, end],
      ],
      0.3,
    ),
    line(
      [
        [left + 3, end],
        [right - 3, end],
      ],
      0.4,
    ),
    line(
      [
        [right - 3, end],
        [right - 3, foot - curl + 5],
      ],
      0.3,
    ),
    ...[30, 80].map((x) => handLoop(x, top, 3, 5.4, Math.floor(random() * 1e6), 0.05)),
  ];

  const fine: string[] = [];
  for (let i = 1; i < sheets; i++) {
    const y = foot + i * 3;
    fine.push(
      line(
        [
          [left + 4 + random() * 2, y],
          [right - 4 - random() * 3, y],
        ],
        0.25,
      ),
    );
  }
  // the head's rule gone over again, finer
  fine.push(line([[left + 1, rule + 2.6], [right - 1, rule + 2.6]], 0.3));
  // the shade under the lifted corner
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    fine.push(
      `M${at(right - curl * t)} ${at(foot - curl * (1 - t) + 1)}L${at(right - curl * t + 3)} ${at(foot - curl * (1 - t) + 5)}`,
    );
  }
  return { ink: ink.join(""), fine: fine.join("") };
}

/** One range of the dial: an outlined, hatched band. @param point a place on the dial, by rating
 * and radius @param gap how far apart the hatching is, in ratings */
export function dialBand(
  point: (rating: number, radius: number) => Point,
  range: { readonly from: number; readonly to: number; readonly inner: number; readonly outer: number },
  gap: number,
  seed: number,
): Drawing {
  const { from, to, inner, outer } = range;
  const random = seeded(seed);
  const steps = Math.max(4, Math.round((to - from) * 16));
  const line = (points: readonly Point[]): string =>
    handLine(points, Math.floor(random() * 1e6), { wobble: 0.5, step: 400, overshoot: 0.8 });
  const arc = (radius: number): string =>
    line(Array.from({ length: steps + 1 }, (_, step) => point(from + ((to - from) * step) / steps, radius)));
  const side = (rating: number): string => line([point(rating, inner), point(rating, outer)]);
  const fine: string[] = [];
  for (let rating = from + gap * 0.6; rating < to - gap * 0.4; rating += gap) {
    const start = rating + (random() - 0.5) * gap * 0.3;
    const [ax, ay] = point(start, inner + 1);
    const [bx, by] = point(Math.min(to, start + gap * 0.9), outer - 1 - random() * 2);
    fine.push(`M${at(ax)} ${at(ay)}L${at(bx)} ${at(by)}`);
  }
  return { ink: [arc(outer), arc(inner), side(from), side(to)].join(""), fine: fine.join("") };
}

// The circled phrase in the home page's opening line. A pen goes round it once per line of
// text: down at the upper start of the words, round, and out past where it began, then lifted
// and set down on the next line. The loops are made to the words' measured size, so they keep an
// even stroke at any length, and are redrawn (without the motion) when the lines break anew.
// With reduced motion they are simply there; without scripts, mark.css draws a plain loop.

import { seeded } from "../../lib/hand-line";

const SVG = "http://www.w3.org/2000/svg";
const STEPS = 30;
/** Milliseconds before the pen first goes down, and between one loop and the next. */
const FIRST_DOWN = 500;
const PEN_LIFT = 170;
/** How much of a Latin line's height is empty above its letters: the loop starts below it, clear
    of the tails of the line above. The other scripts have marks up there. */
const LATIN_HEADROOM = 0.17;

interface Line {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The phrase's lines, relative to the paragraph. A line in mixed scripts can come in pieces. */
function linesOf(phrase: Element, origin: DOMRect): Line[] {
  const lines: Line[] = [];
  for (const { left, top, right, bottom } of phrase.getClientRects()) {
    const same = lines.find((line) => Math.abs(line.top + origin.top - top) < (bottom - top) / 2);
    if (same) {
      same.left = Math.min(same.left, left - origin.left);
      same.right = Math.max(same.right, right - origin.left);
    } else {
      lines.push({
        left: left - origin.left,
        top: top - origin.top,
        right: right - origin.left,
        bottom: bottom - origin.top,
      });
    }
  }
  return lines;
}

/** One loop round a line: a squarish oval, leaning a little, its end drifting off its start. */
function loop({ left, top, right, bottom }: Line, seed: number, fromRight: boolean): string {
  const random = seeded(seed);
  const [cx, cy] = [(left + right) / 2, (top + bottom) / 2];
  // flatter than the padded box, to keep off the words above and below and the comma after
  const [rx, ry] = [(right - left) / 2 - 4, (bottom - top) / 2 - 4];
  const start = Math.PI * (1.2 + random() * 0.08);
  const sweep = Math.PI * 2 * (1.07 + random() * 0.05);
  // two slow swells, not a jitter: a hand wanders, it does not shake
  const [swellA, swellB] = [random() * Math.PI * 2, random() * Math.PI * 2];
  const lean = (random() - 0.35) * 2.5;
  const square = (value: number): number => Math.sign(value) * Math.abs(value) ** 0.72;
  const points = Array.from({ length: STEPS + 1 }, (_, i): readonly [number, number] => {
    const t = i / STEPS;
    const angle = start + sweep * t;
    const [across, down] = [square(Math.cos(angle)), square(Math.sin(angle))];
    const stray = 1.1 * Math.sin(angle * 2 + swellA) + 0.8 * Math.sin(angle * 3 + swellB);
    // it opens outwards as it goes, so the end passes over the start and not along it
    const open = -1.5 + t * 4.5;
    const x = across * (rx + open + stray);
    const y = down * (ry + open + stray) - across * lean;
    return [cx + (fromRight ? -x : x), cy + y];
  });
  const at = (value: number): string => value.toFixed(1);
  const [first] = points;
  if (first === undefined) return "";
  let d = `M${at(first[0])} ${at(first[1])}`;
  for (const [i, [x, y]] of points.entries()) {
    const next = points[i + 1];
    if (i > 0 && next) d += `Q${at(x)} ${at(y)} ${at((x + next[0]) / 2)} ${at((y + next[1]) / 2)}`;
  }
  return d;
}

const paragraph = document.querySelector<HTMLElement>(".intro-lede");
const phrases = [...(paragraph?.querySelectorAll("mark") ?? [])];

if (paragraph && phrases.length > 0) {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fromRight = getComputedStyle(paragraph).direction === "rtl";
  const headroom = paragraph.matches(":lang(en)") ? LATIN_HEADROOM : 0;
  const sheet = document.createElementNS(SVG, "svg");
  sheet.classList.add("pen-circles");
  sheet.setAttribute("aria-hidden", "true");
  let drawnWidth = 0;

  const draw = (moving: boolean): void => {
    const origin = paragraph.getBoundingClientRect();
    drawnWidth = origin.width;
    const lines = phrases.flatMap((phrase) => linesOf(phrase, origin));
    let down = FIRST_DOWN;
    sheet.replaceChildren(
      ...lines.map((line, index) => {
        const path = document.createElementNS(SVG, "path");
        const top = line.top + (line.bottom - line.top) * headroom;
        path.setAttribute("d", loop({ ...line, top }, 11 + index * 7, fromRight));
        path.setAttribute("pathLength", "1");
        if (moving) {
          // a longer loop takes longer, though not in proportion: the hand speeds up
          const time = Math.round(260 + 26 * Math.sqrt(line.right - line.left));
          path.style.animation = `pen-stroke ${String(time)}ms var(--pen-ease) ${String(down)}ms both`;
          down += time + PEN_LIFT;
        }
        return path;
      }),
    );
  };

  // the words must have their own font before they are measured
  void document.fonts.ready.then(() => {
    draw(!still);
    paragraph.append(sheet);
    paragraph.classList.add("is-circled");
    new ResizeObserver(() => {
      if (Math.abs(paragraph.getBoundingClientRect().width - drawnWidth) > 0.5) draw(false);
    }).observe(paragraph);
  });
}

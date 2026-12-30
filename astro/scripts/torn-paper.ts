// Draws the site's torn paper (src/styles/shared/torn-paper.css, src/styles/components/scraps.css):
// strips for the tears that run across the page, and scraps of four papers for cards, each torn
// in its own way. No edge is even and none is quite level. All in both themes.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { seeded } from "../src/lib/hand-line.ts";
import { compactPath } from "../src/lib/svg-path.ts";
import { runCli } from "./cli.ts";

const HELP = `Usage: node scripts/torn-paper.ts [-h]

Draws public/assets/images/torn/*.svg: the tears across the page and the scraps behind cards.
Run it after changing the shapes here or --sheet in src/styles/foundation/tokens.css, then
look at the pages.
`;

const OUTPUT = fileURLToPath(new URL("../public/assets/images/torn/", import.meta.url));

type Theme = "light" | "dark";
type Point = readonly [number, number];
type Profile = (along: number) => number;

const SHADE = { light: ["#4a3716", 0.07], dark: ["#000", 0.16] } as const;
/** `sheet` is --sheet in tokens.css. */
const SHEET = { light: "#ebe3d2", dark: "#211d17" } as const;
const FIBRE = { light: "#fffefa", dark: "#4a443a" } as const;

/** Smooth noise from -1 to 1, with `count` turns over a length of 1. */
function noise(random: () => number, count: number): Profile {
  const heights = Array.from({ length: count + 2 }, () => random() * 2 - 1);
  return (along) => {
    const place = Math.max(0, along) * count;
    const cell = Math.floor(place);
    const share = place - cell;
    const from = heights[cell] ?? 0;
    const to = heights[cell + 1] ?? 0;
    return from + (to - from) * share * share * (3 - 2 * share);
  };
}

/** How a tear runs: from one depth to another, bending, fraying, with fibre `lip` wide. */
interface Tear {
  readonly from: number;
  readonly to: number;
  readonly bend: number;
  readonly fray: number;
  readonly lip: number;
  /** Turns of the bend and of the fray over the edge. */
  readonly turns: readonly [bend: number, fray: number];
}

/** The two lines of a tear: where the fibre ends, and where the paper's face does. */
function profiles(tear: Tear, seed: number): readonly [outer: Profile, face: Profile] {
  const random = seeded(seed);
  const bend = noise(random, tear.turns[0]);
  const nick = noise(random, tear.turns[0] * 4);
  const fray = noise(random, tear.turns[1]);
  const lip = noise(random, Math.round(tear.turns[1] / 5));
  const outer: Profile = (t) =>
    tear.from + (tear.to - tear.from) * t + bend(t) * tear.bend + nick(t) * tear.bend * 0.4 + fray(t) * tear.fray;
  return [outer, (t) => outer(t) + tear.lip * (0.75 + lip(t) * 0.6 + fray(t) * 0.25)];
}

const round = (value: number): number => Math.round(value * 10) / 10;
const path = (points: readonly Point[]): string =>
  compactPath(`M${points.map(([x, y]) => `${round(x)} ${round(y)}`).join("L")}Z`);

/** The fibre along a torn edge: the outline again under the face, thick and a little off it. */
const fibre = (id: string, width: number, colour: string): string =>
  `<use href="#${id}" x="1.5" y="-.6" fill="${colour}" stroke="${colour}" stroke-width="${String(width)}"/>`;

const WIDTH = 1600;
const HEIGHT = 96;

/** Tears across the page. The sheet shows below a "top" and above a "foot". */
const STRIPS = {
  top: { from: 66, to: 26, bend: 9, fray: 1.3, lip: 4, turns: [9, 260] },
  foot: { from: 30, to: 62, bend: 12, fray: 1, lip: 3, turns: [6, 200] },
  end: { from: 28, to: 60, bend: 7, fray: 2.4, lip: 6, turns: [14, 190] },
} as const satisfies Readonly<Record<string, Tear>>;

function strip(name: keyof typeof STRIPS, theme: Theme): string {
  const tear: Tear = STRIPS[name];
  const [, face] = profiles(tear, name.length * 7);
  const foot = name === "foot";
  // past both ends, so that no edge shows there
  const steps = Array.from({ length: 180 }, (_, index) => index * 9 - 4);
  const across = (profile: Profile): Point[] =>
    steps.map((x) => [x, foot ? HEIGHT - profile(x / WIDTH) : profile(x / WIDTH)]);
  const close: Point[] = foot
    ? [[WIDTH + 20, -20], [-20, -20]]
    : [[WIDTH + 20, HEIGHT + 20], [-20, HEIGHT + 20]];
  const under = path([...across(face), ...close]);
  const [shade, depth] = SHADE[theme];
  // the page lies on the sheet and the light is above: only its upper edge throws a shadow
  const shadow = foot
    ? ""
    : `<clipPath id="c"><use href="#u"/></clipPath><g clip-path="url(#c)" fill="none" stroke="${shade}" stroke-opacity="${String(depth)}">${[5, 11, 19].map((width) => `<use href="#u" stroke-width="${String(width)}"/>`).join("")}</g>`;
  const size = `viewBox="0 0 ${String(WIDTH)} ${String(HEIGHT)}" width="${String(WIDTH)}" height="${String(HEIGHT)}" preserveAspectRatio="none"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" ${size}><defs><path id="u" d="${under}"/></defs>${fibre("u", tear.lip * 2, FIBRE[theme])}<use href="#u" fill="${SHEET[theme]}"/>${shadow}</svg>\n`;
}

/** The torn top of a card's label, one colour for a mask (src/styles/components/project-media.css). */
function label(): string {
  const [outer] = profiles({ from: 4, to: 7, bend: 3, fray: 0.7, lip: 0, turns: [13, 200] }, 5);
  const points = Array.from({ length: 151 }, (_, index): Point => [index * 6, outer(index / 150)]);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 14" width="900" height="14"><path d="${path([...points, [900, 14], [0, 14]])}"/></svg>\n`;
}

/** A scrap is drawn this large and cut in nine (border-image): its edges keep their depth. */
const SCRAP = [600, 300] as const;

interface Scrap {
  /** The colours of its face and of its fibre. */
  readonly light: readonly [face: string, fibre: string];
  readonly dark: readonly [face: string, fibre: string];
  /** Its edges: top, right, bottom, left, each read along the page. */
  readonly edges: readonly [Tear, Tear, Tear, Tear];
}

const cut = (from: number, to: number): Tear => ({ from, to, bend: 0.4, fray: 0, lip: 0, turns: [3, 10] });
const torn = (from: number, to: number, bend: number, fray: number, lip: number): Tear => ({
  from,
  to,
  bend,
  fray,
  lip,
  turns: [6, 84],
});

const SCRAPS = {
  // a notebook leaf, pulled out by its top, the foot ripped off at a slant
  lined: {
    light: ["#fffdf5", "#fff"],
    dark: ["#26231d", "#4c463b"],
    edges: [torn(9, 13, 3, 2.6, 2.5), cut(8, 11), torn(9, 23, 4, 1, 3), cut(9, 7)],
  },
  // thick brown paper, coarse on every side
  kraft: {
    light: ["#dfcba6", "#f4ead5"],
    dark: ["#382d1f", "#5f4e37"],
    edges: [torn(19, 10, 5, 1.8, 6), torn(10, 17, 4, 1.8, 5), torn(11, 18, 5, 1.8, 6), torn(15, 9, 4, 1.8, 5)],
  },
  // squared paper: three straight sides, one corner gone
  squared: {
    light: ["#f3f6ee", "#fff"],
    dark: ["#1e2722", "#3d4a42"],
    edges: [cut(9, 7), torn(8, 24, 4, 1.1, 3.5), cut(11, 8), torn(20, 9, 4, 1.1, 3.5)],
  },
  // newsprint: thin, torn along a ruler, never quite straight
  news: {
    light: ["#eeebe3", "#fbfaf5"],
    dark: ["#2b2a27", "#494641"],
    edges: [torn(8, 17, 1.6, 1.5, 1.8), torn(9, 11, 1.4, 1.5, 1.6), torn(16, 8, 1.6, 1.5, 1.8), torn(12, 8, 1.4, 1.5, 1.6)],
  },
} as const satisfies Readonly<Record<string, Scrap>>;

function scrap(name: keyof typeof SCRAPS, theme: Theme): string {
  const { edges, ...colours }: Scrap = SCRAPS[name];
  const [face, rim] = colours[theme];
  const [width, height] = SCRAP;
  const [top, right, bottom, left] = edges.map((edge, index) => profiles(edge, name.length * 31 + index * 5)[1]);
  if (!top || !right || !bottom || !left) throw new Error(`${name} has a side missing`);
  const along = (length: number, start: number, end: number): number[] => {
    const count = Math.round((end - start) / 6);
    return Array.from({ length: count + 1 }, (_, index) => (start + ((end - start) * index) / count) / length);
  };
  // each side runs from where the one before it ends
  const x = along(width, left(0), width - right(0));
  const back = along(width, left(1), width - right(1));
  const y = along(height, top(1), height - bottom(1));
  const outline = path([
    ...x.map((t): Point => [t * width, top(t)]),
    ...y.map((t): Point => [width - right(t), t * height]),
    ...back.toReversed().map((t): Point => [t * width, height - bottom(t)]),
    ...y.toReversed().map((t): Point => [left(t), t * height]),
  ]);
  const lip = Math.max(...edges.map((edge) => edge.lip));
  // drawn in, as a filter on every card would be worked out again on each repaint
  const shadow = [5, 3, 1]
    .map((spread) => `<use href="#o" y="2.5" fill="#32230a" stroke="#32230a" stroke-width="${String(spread)}" opacity=".06"/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${String(width)} ${String(height)}" width="${String(width)}" height="${String(height)}"><defs><path id="o" d="${outline}"/></defs>${shadow}${fibre("o", lip * 1.5, rim)}<use href="#o" fill="${face}"/></svg>\n`;
}

await runCli({ name: "torn-paper.ts", help: HELP, flags: [] }, async () => {
  await mkdir(OUTPUT, { recursive: true });
  const themes: readonly Theme[] = ["light", "dark"];
  const drawn = [
    ["label", label()] as const,
    ...themes.flatMap((theme) => [
    ...(["top", "foot", "end"] as const).map((name) => [`${name}-${theme}`, strip(name, theme)] as const),
    ...(["lined", "kraft", "squared", "news"] as const).map((name) => [`${name}-${theme}`, scrap(name, theme)] as const),
    ]),
  ];
  await Promise.all(drawn.map(async ([name, svg]) => writeFile(join(OUTPUT, `${name}.svg`), svg)));
  process.stderr.write(`torn-paper.ts: wrote ${String(drawn.length)} drawings to ${OUTPUT}\n`);
  return 0;
});

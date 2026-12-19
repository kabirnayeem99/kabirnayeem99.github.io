// The reading page atlas: where favourite books take place (book-places.json), projected into
// the frame atlas-land.ts is drawn in.
//
// Frame: equidistant cylindrical with 40°N as the standard parallel, 142°W to 78°E and 13°N
// to 71°N, 720 units wide. Bengal lies east of it and is drawn enlarged in an inset over the
// Atlantic (83.4°E to 92.6°E, 20.9°N to 25.4°N, standard parallel 24°N).

import { readSiteContentFile } from "./content-loader-shared.ts";
import { bookPlacesSchema } from "./content-schema.ts";
import type { Lang } from "./locale-config.ts";
import { scriptLang, type ScriptLang } from "./script-lang.ts";

const RAD = Math.PI / 180;
const MAIN = { lon0: -142, lon1: 78, lat1: 71, lat0: 13, cos: Math.cos(40 * RAD) };
const BENGAL = { lon0: 83.4, lon1: 92.6, lat0: 20.9, lat1: 25.4, cos: Math.cos(24 * RAD) };

const round1 = (value: number): number => Math.round(value * 10) / 10;

export const ATLAS_WIDTH = 720;
const SCALE = ATLAS_WIDTH / ((MAIN.lon1 - MAIN.lon0) * MAIN.cos);
export const ATLAS_HEIGHT = round1((MAIN.lat1 - MAIN.lat0) * SCALE);

const insetX = (-58 - MAIN.lon0) * MAIN.cos * SCALE;
const insetY = (MAIN.lat1 - 36) * SCALE;
const insetWidth = 34 * MAIN.cos * SCALE;
const insetScale = insetWidth / ((BENGAL.lon1 - BENGAL.lon0) * BENGAL.cos);

/** The Bengal inset's frame, in map units. */
export const ATLAS_INSET = {
  x: round1(insetX),
  y: round1(insetY),
  width: round1(insetWidth),
  height: round1((BENGAL.lat1 - BENGAL.lat0) * insetScale),
} as const;

interface Point {
  readonly lat: number;
  readonly lon: number;
}

const inBengal = ({ lat, lon }: Point): boolean =>
  lon >= BENGAL.lon0 && lon <= BENGAL.lon1 && lat >= BENGAL.lat0 && lat <= BENGAL.lat1;

/** A point's position in map units: in the Bengal inset when it falls inside Bengal. */
function project(point: Point): { readonly x: number; readonly y: number } {
  if (inBengal(point)) {
    return {
      x: round1(insetX + (point.lon - BENGAL.lon0) * BENGAL.cos * insetScale),
      y: round1(insetY + (BENGAL.lat1 - point.lat) * insetScale),
    };
  }
  return {
    x: round1((point.lon - MAIN.lon0) * MAIN.cos * SCALE),
    y: round1((MAIN.lat1 - point.lat) * SCALE),
  };
}

/** The stroke a book's mark is drawn with: solid Bangla, dashed English, dotted Urdu and Arabic. */
export type ReadIn = "bn" | "en" | "ur-ar";

const readIn = (lang: ScriptLang | undefined): ReadIn => {
  if (lang === "bn") return "bn";
  return lang === undefined ? "en" : "ur-ar";
};

interface SnapshotBook {
  readonly title: string;
  readonly href: string;
  readonly imageLocal: string;
  readonly imageFileName: string;
}

interface AtlasBook<B extends SnapshotBook> {
  readonly book: B;
  readonly lang: ScriptLang | undefined;
}

interface AtlasPlace<B extends SnapshotBook> {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly readIn: ReadIn;
  readonly books: readonly AtlasBook<B>[];
  /** SVG path data for a journey, in map units. */
  readonly route?: string;
}

export interface Atlas<B extends SnapshotBook> {
  readonly home: { readonly x: number; readonly y: number; readonly name: string };
  /** Nearest the home pin first. */
  readonly places: readonly AtlasPlace<B>[];
}

/** Great-circle distance in radians. */
function distance(a: Point, b: Point): number {
  const h =
    Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 +
    Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 2 * Math.asin(Math.sqrt(h));
}

/** The atlas in one language. Books missing from `books` (the snapshot) are left out. */
export function buildAtlas<B extends SnapshotBook>(books: readonly B[], lang: Lang): Atlas<B> {
  const data = readSiteContentFile("book-places.json", bookPlacesSchema);
  const byFile = new Map(books.map((book) => [book.imageFileName, book]));
  const places = data.places.flatMap((place): AtlasPlace<B>[] => {
    const found = place.books.flatMap((file) => byFile.get(file) ?? []);
    const [first] = found;
    if (first === undefined) return [];
    const route = place.route?.map((stop) => project(stop));
    return [
      {
        id: place.id,
        name: place.names[lang],
        ...project(place),
        readIn: readIn(scriptLang(first.title)),
        books: found.map((book) => ({ book, lang: scriptLang(book.title) })),
        ...(route === undefined ? {} : { route: `M${route.map(({ x, y }) => `${x} ${y}`).join("L")}` }),
      },
    ];
  });
  const order = new Map(data.places.map((place) => [place.id, distance(data.home, place)]));
  return {
    home: { ...project(data.home), name: data.home.names[lang] },
    places: places.toSorted((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)),
  };
}

/**
 * How long an outline is, in map units: for drawing it on with a dash as long as itself. Reads
 * the straight-line paths atlas-land.ts is made of (M, L, Z, absolute or relative).
 */
export function outlineLength(d: string): number {
  const tokens = d.match(/[MLZmlz]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  let command = "M";
  let [x, y, startX, startY, total] = [0, 0, 0, 0, 0];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] ?? "";
    if (/^[MLZmlz]$/.test(token)) {
      command = token;
      if (command === "Z" || command === "z") {
        total += Math.hypot(startX - x, startY - y);
        [x, y] = [startX, startY];
      }
      continue;
    }
    const a = Number(token);
    const b = Number(tokens[++i]);
    const relative = command === "m" || command === "l";
    const [nx, ny] = relative ? [x + a, y + b] : [a, b];
    if (command === "M" || command === "m") {
      [startX, startY] = [nx, ny];
      // further pairs after a move are lines
      command = relative ? "l" : "L";
    } else {
      total += Math.hypot(nx - x, ny - y);
    }
    [x, y] = [nx, ny];
  }
  return Math.ceil(total);
}

/** The corners of one outline (an M … z run of atlas-land.ts), in absolute map units. */
function corners(d: string): [number, number][] {
  const tokens = d.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const out: [number, number][] = [];
  let [x, y] = [0, 0];
  for (let i = 0; i + 1 < tokens.length; i += 2) {
    const a = Number(tokens[i]);
    const b = Number(tokens[i + 1]);
    // the first pair is where the pen goes down (M); the rest are steps from there (l)
    [x, y] = i === 0 ? [a, b] : [x + a, y + b];
    out.push([x, y]);
  }
  return out;
}

function inside([px, py]: readonly [number, number], polygon: readonly [number, number][]): boolean {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i] ?? [0, 0];
    const [xj, yj] = polygon[j] ?? [0, 0];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/**
 * Only the country washes a book is set in: of an atlas-land.ts wash (one M … z outline per
 * country piece), the outlines holding one of the points, or passing within `near` map units
 * of it (a coastal town can sit just off a coarse coastline).
 */
export function washesAt(d: string, points: readonly (readonly [number, number])[], near = 4): string {
  return d
    .split(/(?=M)/)
    .filter((outline) => {
      const polygon = corners(outline);
      return points.some(
        (point) => inside(point, polygon) || polygon.some(([x, y]) => Math.hypot(x - point[0], y - point[1]) <= near),
      );
    })
    .join("");
}

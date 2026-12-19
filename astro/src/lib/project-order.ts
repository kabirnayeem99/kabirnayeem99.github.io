// Order of the cards within a project group.

import { seeded, wander, type Point } from "./hand-line.ts";

/** Latest year named in a card's meta line ("২০২৪ - …", "2025–2026"); undated cards get 0. */
export function metaYear(meta: string | undefined): number {
  const latinDigits = (meta ?? "").replace(/[০-৯٠-٩۰-۹]/gu, (digit) => {
    const code = digit.charCodeAt(0);
    return String(code - (code >= 0x09e6 ? 0x09e6 : code >= 0x06f0 ? 0x06f0 : 0x0660));
  });
  return Math.max(0, ...(latinDigits.match(/(?<!\d)(?:19|20)\d{2}(?!\d)/g) ?? []).map(Number));
}

// Array sort is stable, so cards from the same year keep the order they are written in.
export function newestFirst<T extends { readonly meta?: string }>(cards: readonly T[]): readonly T[] {
  return [...cards].sort((a, b) => metaYear(b.meta) - metaYear(a.meta));
}

interface CardShelf<T> {
  readonly title: string;
  readonly items: readonly T[];
}

/** One stop on the projects route: a year, and each group's cards from that year. */
export interface RouteStop<S> {
  readonly year: number;
  readonly shelves: readonly S[];
}

/**
 * The projects page as a route, oldest year first: every year any card names, each holding
 * the groups (in written order) cut down to that year's cards. Groups with none are left out.
 * Undated cards (year 0) come first.
 */
export function projectRoute<T extends { readonly meta?: string }, S extends CardShelf<T>>(
  groups: readonly S[],
): readonly RouteStop<S>[] {
  const years = [...new Set(groups.flatMap((group) => group.items.map((item) => metaYear(item.meta))))];
  return years
    .sort((a, b) => a - b)
    .map((year) => ({
      year,
      shelves: groups
        .map((group) => ({ ...group, items: group.items.filter((item) => metaYear(item.meta) === year) }))
        .filter((group) => group.items.length > 0),
    }));
}

/** Width of the margin the route line wanders in, in pixels; the line keeps near its middle. */
export const ROUTE_LINE_WIDTH = 76;

/**
 * The route's pencil line down the margin, in pixels from its top: a footpath that sways,
 * drifts and every so often loops, `length` long. Each stop shows a different stretch of it.
 */
export function routeLine(length: number, seed: number): string {
  const random = seeded(seed);
  const middle = ROUTE_LINE_WIDTH / 2;
  const chunk = 900;
  const step = 150;
  let d = "";
  for (let top = 0; top < length; top += chunk) {
    const stops: Point[] = [];
    for (let y = top; y <= top + chunk; y += step) {
      const end = y === top || y === top + chunk;
      stops.push([end ? middle : middle + (random() - 0.5) * 8, y]);
    }
    d += wander(stops, seed + top, 0.06);
  }
  return d;
}

interface PlateImage {
  readonly width: number;
  readonly height: number;
  readonly place?: boolean;
}

type ImageOf<T extends { readonly images?: readonly PlateImage[] }> = NonNullable<T["images"]>[number];

/** A year's pictures laid out as one plate: a large hero, the rest small prints around it. */
export interface RoutePlate<T, I> {
  readonly hero: I;
  /** The project the hero shows. */
  readonly heroOf: T;
  readonly thumbs: readonly I[];
}

/**
 * The hero is the first project's own screenshot (written order puts the main work first), a
 * wide one if it has any; photos of places never lead. Every other picture of the year, in
 * written order, becomes a thumbnail. Undefined when the year has no screenshot.
 */
export function routePlate<T extends { readonly images?: readonly PlateImage[] }>(
  items: readonly T[],
): RoutePlate<T, ImageOf<T>> | undefined {
  const imagesOf = (item: T): readonly ImageOf<T>[] => item.images ?? [];
  for (const item of items) {
    const shots = imagesOf(item).filter((image) => image.place !== true);
    const hero = shots.find((image) => image.width > image.height) ?? shots[0];
    if (hero !== undefined) {
      return { hero, heroOf: item, thumbs: items.flatMap(imagesOf).filter((image) => image !== hero) };
    }
  }
  return undefined;
}

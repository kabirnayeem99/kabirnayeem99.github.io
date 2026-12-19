// The home shelf after "Last read": hand-picked books, newest read first. Picks missing from
// the snapshot are skipped; with none left, recent reads fill in.

import { parseReadDate } from "./read-date.ts";

interface SnapshotBook {
  readonly imageFileName: string;
  readonly dateRead: string | null;
}

const readTime = (book: SnapshotBook): number => parseReadDate(book.dateRead)?.getTime() ?? 0;

/** `books` is the snapshot, newest first: its first book is "Last read" and is never repeated. */
export function selectShelfPicks<T extends SnapshotBook>(
  books: readonly T[],
  pickedFileNames: readonly string[],
  limit: number,
): readonly T[] {
  const lastRead = books[0];
  const byFile = new Map(books.map((book) => [book.imageFileName, book]));
  const picked = pickedFileNames
    .flatMap((fileName) => byFile.get(fileName) ?? [])
    .filter((book) => book !== lastRead)
    .sort((a, b) => readTime(b) - readTime(a))
    .slice(0, limit);
  return picked.length > 0 ? picked : books.slice(1, 1 + limit);
}

/** `count` items chosen at random, in their original order. */
export function pickAtRandom<T>(items: readonly T[], count: number, random: () => number = Math.random): readonly T[] {
  const draws = items.map((_, index): [number, number] => [random(), index]);
  const chosen = new Set(
    draws
      .sort(([a], [b]) => a - b)
      .slice(0, Math.max(0, count))
      .map(([, index]) => index),
  );
  return items.filter((_, index) => chosen.has(index));
}

/** The `count` items to show: every one to keep, then `fill`'s choice among the rest. */
export function keepAndFill<T>(
  items: readonly T[],
  count: number,
  isKept: (item: T) => boolean,
  fill: (rest: readonly T[], room: number) => readonly T[],
): ReadonlySet<T> {
  const kept = items.filter(isKept);
  const rest = items.filter((item) => !isKept(item));
  return new Set([...kept, ...fill(rest, Math.max(0, count - kept.length))]);
}

// The reading page's charts, worked out at build time from the Goodreads snapshot (when each
// book was read) and book-facts.json (pages, genres, year written, author, language, the
// average rating), both written by scripts/goodreads_snapshot. Pure functions: the page
// draws the SVG, tests/unit/reading-charts.test.ts checks the sums.

interface FactBook {
  readonly title: string;
  readonly author: string;
  readonly pages: number | null;
  readonly published: number | null;
  readonly language: string;
  readonly genres: readonly string[];
  readonly averageRating: number | null;
  readonly ratingsCount: number;
}

export interface ReadBook extends FactBook {
  readonly id: string;
  /** The year the book was read, or null when Goodreads has no date. */
  readonly yearRead: number | null;
  /** The cover in the Goodreads snapshot, a site path. */
  readonly cover?: string;
}

export interface YearPages {
  readonly year: number;
  readonly pages: number;
  readonly books: number;
  /** The year's longest book. */
  readonly longest: { readonly title: string; readonly pages: number } | null;
}

/** Pages read per year, oldest year first; years with no dated book are left out. */
export function pagesByYear(books: readonly ReadBook[]): YearPages[] {
  const years = new Map<number, ReadBook[]>();
  for (const book of books) {
    if (book.yearRead === null) continue;
    const list = years.get(book.yearRead) ?? [];
    list.push(book);
    years.set(book.yearRead, list);
  }
  return [...years.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, list]) => {
      let longest: YearPages["longest"] = null;
      let pages = 0;
      for (const book of list) {
        if (book.pages === null) continue;
        pages += book.pages;
        if (longest === null || book.pages > longest.pages) longest = { title: book.title, pages: book.pages };
      }
      return { year, pages, books: list.length, longest };
    });
}

export interface LengthBin {
  /** Lower bound in pages; the last bin runs on without an upper bound. */
  readonly from: number;
  readonly to: number | null;
  readonly count: number;
}

/** Books counted in 100-page bins, the last bin open-ended. */
export function lengthBins(books: readonly ReadBook[], width = 100, last = 800): LengthBin[] {
  const bins: LengthBin[] = [];
  for (let from = 0; from <= last; from += width) {
    const to = from === last ? null : from + width;
    const count = books.filter(
      (book) => book.pages !== null && book.pages >= from && (to === null || book.pages < to),
    ).length;
    bins.push({ from, to, count });
  }
  return bins;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] ?? upper) + upper) / 2;
}

/** The n longest books, longest first. */
export function longestBooks(books: readonly ReadBook[], n: number): ReadBook[] {
  return books
    .filter((book) => book.pages !== null)
    .sort((a, b) => (b.pages ?? 0) - (a.pages ?? 0))
    .slice(0, n);
}

export interface Tally {
  readonly name: string;
  readonly count: number;
}

/** The most-read authors, at least `min` books each, most first (ties by name). */
export function topAuthors(books: readonly ReadBook[], n: number, min = 2): Tally[] {
  const counts = new Map<string, number>();
  for (const book of books) {
    if (book.author === "") continue;
    counts.set(book.author, (counts.get(book.author) ?? 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, count]) => count >= min)
    .sort(([a, x], [b, y]) => (y === x ? a.localeCompare(b) : y - x))
    .slice(0, n)
    .map(([name, count]) => ({ name, count }));
}

/** Books per edition language, most first; languages read once or twice fold into "other". */
export function languageTally(books: readonly ReadBook[], keep: readonly string[]): Tally[] {
  const counts = new Map<string, number>();
  let other = 0;
  for (const book of books) {
    if (keep.includes(book.language)) counts.set(book.language, (counts.get(book.language) ?? 0) + 1);
    else other += 1;
  }
  const tallies = [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  return other > 0 ? [...tallies, { name: "", count: other }] : tallies;
}

/** Rounds a scale's top up to a tidy number for the axis: 1, 2 or 5 times a power of ten. */
export function niceCeiling(value: number): number {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) {
    if (step * power >= value) return step * power;
  }
  return 10 * power;
}

/** The radar's genre shelves, clockwise from the top. */
const SHELVES = ["thrillers", "classics", "literary", "horror", "history", "speculative", "humour", "ideas"] as const;
type ShelfKey = (typeof SHELVES)[number];

/** The Goodreads genres that put a book on each shelf. */
const SHELF_GENRES: Readonly<Record<ShelfKey, readonly string[]>> = {
  thrillers: ["Mystery", "Thriller", "Mystery Thriller", "Crime", "Suspense", "Psychological Thriller"],
  classics: ["Classics"],
  literary: ["Literary Fiction", "Literature", "Contemporary", "Short Stories"],
  horror: ["Horror", "Paranormal"],
  history: ["History", "Historical Fiction", "Historical"],
  speculative: ["Science Fiction", "Fantasy"],
  humour: ["Humor", "Comedy"],
  ideas: ["Philosophy", "Psychology", "Self Help"],
};

export interface Shelf {
  readonly key: ShelfKey;
  readonly count: number;
  /** Its best-known books, most-rated first: the covers shown on hover. */
  readonly examples: readonly ReadBook[];
}

/** Popular genres: readers tag their old favourites "Classics" too (Christie, The Shining). */
const POPULAR: readonly ShelfKey[] = ["thrillers", "horror", "speculative", "humour"];
/** Written after this, a book has not yet had the time to become a classic. */
const CLASSIC_UNTIL = 1970;
/** Before this even a horror story or a scientific romance is one (Jekyll, The Time Machine). */
const OLD_ENOUGH = 1900;

const isOn = (book: ReadBook, key: ShelfKey): boolean =>
  SHELF_GENRES[key].some((genre) => book.genres.includes(genre));

/**
 * Whether a book is a classic: tagged one, old enough, and not popular fiction unless readers
 * call it literature as well (Kafka) or it is from before 1900. Many Bengali editions carry the
 * reprint's year, so a book is taken to be as old as its author's earliest here (`since`).
 */
function isClassic(book: ReadBook, since: number | null): boolean {
  if (!isOn(book, "classics")) return false;
  if (since !== null && since > CLASSIC_UNTIL) return false;
  const popular = POPULAR.some((key) => isOn(book, key));
  return !popular || book.genres.includes("Literature") || (book.published !== null && book.published < OLD_ENOUGH);
}

/**
 * Each book sits on one shelf. A true classic is a classic first; after that, when its genres
 * name several, the first in this order wins, so a literary novel with a murder in it counts as
 * literary fiction, not a thriller.
 */
const SHELF_ORDER: readonly ShelfKey[] = [
  "literary",
  "horror",
  "speculative",
  "thrillers",
  "history",
  "humour",
  "ideas",
];

function shelfOf(book: ReadBook, since: number | null): ShelfKey | null {
  if (isClassic(book, since)) return "classics";
  return SHELF_ORDER.find((key) => isOn(book, key)) ?? null;
}

/** The year of each author's earliest book on the list. */
function earliestByAuthor(books: readonly ReadBook[]): ReadonlyMap<string, number> {
  const earliest = new Map<string, number>();
  for (const { author, published } of books) {
    if (published !== null) earliest.set(author, Math.min(published, earliest.get(author) ?? published));
  }
  return earliest;
}

/** What a book adds to a shelf worth showing, by its Goodreads genres: each group counts once. */
const WEIGHTS: readonly (readonly [weight: number, genres: readonly string[]])[] = [
  [3, ["Literature", "Literary Fiction", "Poetry", "Plays", "Essays"]],
  [2, ["Philosophy", "History", "Religion", "Islam", "Science", "Politics", "Biography", "Memoir", "Autobiography"]],
  [1, ["Historical Fiction", "Short Stories", "Contemporary", "Drama", "Magical Realism", "Travel", "Satire"]],
  [-3, ["Mystery", "Thriller", "Mystery Thriller", "Crime", "Suspense", "Horror", "Paranormal", "Fantasy"]],
  [-2, ["Young Adult", "Childrens", "Juvenile", "Romance", "Adventure", "Comedy", "Pulp"]],
  [-2, ["Self Help", "Business", "Personal Development", "Productivity", "Programming", "Reference"]],
];

/** How well a book represents its group: what it is first, then how known and liked it is. */
function standing(book: ReadBook): number {
  // Goodreads has no genres for many Bengali books, but a history says so in its title
  const named = /ইতিহাস|\bhistory\b/i.test(book.title) && book.genres.length === 0 ? ["History"] : book.genres;
  const kind = WEIGHTS.reduce(
    (sum, [weight, genres]) => sum + (genres.some((genre) => named.includes(genre)) ? weight : 0),
    // an old book people still read has earned its place, a whodunit of the 1930s included
    (isClassic(book, book.published) ? 3 : 0) + (book.published !== null && book.published <= CLASSIC_UNTIL ? 1 : 0),
  );
  // up to about 1.2, so fame settles only near ties; English titles, which most visitors can
  // read off the cover, a little ahead
  const known = (Math.log10(book.ratingsCount + 1) * (book.averageRating ?? 0)) / 25;
  return kind + known * (book.language === "English" ? 1.25 : 1);
}

/** The books that best stand for a list, best first: one to an author while there is a choice. */
export function representatives(books: readonly ReadBook[], count = 3): ReadBook[] {
  const ranked = books.toSorted((x, y) => standing(y) - standing(x));
  const first = ranked.filter((book, index) => ranked.findIndex(({ author }) => author === book.author) === index);
  const rest = ranked.filter((book) => !first.includes(book));
  return [...first, ...rest].slice(0, count);
}

/** How many books sit on each genre shelf, by their Goodreads genres. */
export function genreShelves(books: readonly ReadBook[], examples = 3): Shelf[] {
  const earliest = earliestByAuthor(books);
  return SHELVES.map((key) => {
    const onShelf = books.filter((book) => shelfOf(book, earliest.get(book.author) ?? null) === key);
    return {
      key,
      count: onShelf.length,
      examples: representatives(onShelf, examples),
    };
  });
}

export interface Band {
  /** Lower bound; null for the open first band. */
  readonly from: number | null;
  /** Upper bound (exclusive); null for the open last band. */
  readonly to: number | null;
  readonly count: number;
  /** The band's best-known books (most Goodreads ratings first). */
  readonly examples: readonly ReadBook[];
}

function bands(
  books: readonly ReadBook[],
  edges: readonly number[],
  valueOf: (book: ReadBook) => number | null,
  examples: number,
): Band[] {
  const bounds: [number | null, number | null][] = [
    [null, edges[0] ?? null],
    ...edges.map((edge, index): [number | null, number | null] => [edge, edges[index + 1] ?? null]),
  ];
  return bounds.map(([from, to]) => {
    const inside = books.filter((book) => {
      const value = valueOf(book);
      return value !== null && (from === null || value >= from) && (to === null || value < to);
    });
    return {
      from,
      to,
      count: inside.length,
      examples: representatives(inside, examples),
    };
  });
}

/** Eras the books were first published in: before 1900, 1900-49, 1950-79, then decades. */
const ERA_EDGES = [1900, 1950, 1980, 1990, 2000, 2010, 2020] as const;

export function eraBands(books: readonly ReadBook[], examples = 3): Band[] {
  return bands(books, ERA_EDGES, (book) => book.published, examples);
}

/** Goodreads averages in quarter-star ranges, from under 3.5 to 4.5 and up. */
const RATING_EDGES = [3.5, 3.75, 4, 4.25, 4.5] as const;

export function ratingBands(books: readonly ReadBook[], examples = 3): Band[] {
  return bands(books, RATING_EDGES, (book) => (book.ratingsCount >= 20 ? book.averageRating : null), examples);
}

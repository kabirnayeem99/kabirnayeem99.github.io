import assert from "node:assert/strict";
import { test } from "node:test";
import {
  genreShelves,
  eraBands,
  ratingBands,
  representatives,
  languageTally,
  lengthBins,
  longestBooks,
  median,
  niceCeiling,
  pagesByYear,
  topAuthors,
  type ReadBook,
} from "../../src/lib/reading-charts.ts";

const book = (overrides: Partial<ReadBook>): ReadBook => ({
  id: "1",
  title: "A book",
  author: "Someone",
  pages: 100,
  published: 1990,
  language: "Bengali",
  genres: ["Fiction"],
  averageRating: 4,
  ratingsCount: 100,
  yearRead: 2020,
  ...overrides,
});

test("pages per year add up and name each year's longest book; undated books are left out", () => {
  const years = pagesByYear([
    book({ yearRead: 2019, pages: 300, title: "Long" }),
    book({ yearRead: 2019, pages: 120 }),
    book({ yearRead: 2018, pages: null }),
    book({ yearRead: null, pages: 900 }),
  ]);
  assert.deepEqual(years, [
    { year: 2018, pages: 0, books: 1, longest: null },
    { year: 2019, pages: 420, books: 2, longest: { title: "Long", pages: 300 } },
  ]);
});

test("length bins are 100 pages wide and the last one is open-ended", () => {
  const bins = lengthBins([book({ pages: 99 }), book({ pages: 100 }), book({ pages: 1200 }), book({ pages: null })]);
  assert.equal(bins.length, 9);
  assert.deepEqual(bins[0], { from: 0, to: 100, count: 1 });
  assert.deepEqual(bins[1], { from: 100, to: 200, count: 1 });
  assert.deepEqual(bins.at(-1), { from: 800, to: null, count: 1 });
});

test("median, longest books and tidy axis tops", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([]), 0);
  assert.deepEqual(
    longestBooks(
      [book({ title: "a", pages: 10 }), book({ title: "b", pages: 30 }), book({ title: "c", pages: null })],
      2,
    ).map((entry) => entry.title),
    ["b", "a"],
  );
  assert.equal(niceCeiling(7292), 10_000);
  assert.equal(niceCeiling(1800), 2000);
  assert.equal(niceCeiling(23), 25);
  assert.equal(niceCeiling(0), 1);
});

test("top authors need two books, and other languages fold into one count", () => {
  const books = [book({ author: "A" }), book({ author: "A" }), book({ author: "B" }), book({ author: "" })];
  assert.deepEqual(topAuthors(books, 5), [{ name: "A", count: 2 }]);
  assert.deepEqual(
    languageTally(
      [
        book({ language: "English" }),
        book({ language: "Bengali" }),
        book({ language: "Bengali" }),
        book({ language: "" }),
      ],
      ["Bengali", "English"],
    ),
    [
      { name: "Bengali", count: 2 },
      { name: "English", count: 1 },
      { name: "", count: 1 },
    ],
  );
});

test("each book sits on one genre shelf, literary fiction first, best-known first", () => {
  const shelves = genreShelves([
    book({ title: "Literary crime", genres: ["Mystery", "Literary Fiction"], ratingsCount: 10 }),
    book({ title: "Famous", genres: ["Thriller"], ratingsCount: 900 }),
    book({ title: "Quiet", genres: ["Crime"], ratingsCount: 5 }),
    book({ title: "Neither", genres: ["Fiction"] }),
  ]);
  const byKey = Object.fromEntries(shelves.map((shelf) => [shelf.key, shelf.examples.map((example) => example.title)]));
  assert.deepEqual(byKey["thrillers"], ["Famous", "Quiet"]);
  assert.deepEqual(byKey["literary"], ["Literary crime"]);
  assert.equal(
    shelves.reduce((sum, shelf) => sum + shelf.count, 0),
    3,
  );
});

test("a group is shown by its most substantial books, then its best known, one to an author", () => {
  const picks = representatives([
    book({ title: "Bestseller", author: "A", genres: ["Thriller"], ratingsCount: 3_000_000 }),
    book({ title: "Novel", author: "B", genres: ["Literature"], ratingsCount: 50 }),
    book({ title: "Same author", author: "B", genres: ["Literature"], ratingsCount: 40 }),
    book({ title: "History", author: "C", genres: ["History"], ratingsCount: 10 }),
  ]);
  assert.deepEqual(picks.map(({ title }) => title), ["Novel", "History", "Bestseller"]);
});

test("only old books that are not popular fiction are classics", () => {
  const shelves = genreShelves([
    book({ title: "Dickens", author: "D", published: 1859, genres: ["Classics", "Literature"] }),
    book({ title: "Christie", author: "C", published: 1934, genres: ["Mystery", "Classics"] }),
    book({ title: "The Shining", author: "K", published: 1977, genres: ["Horror", "Classics"] }),
    book({ title: "Jekyll", author: "S", published: 1886, genres: ["Classics", "Horror"] }),
    book({ title: "Kafka", author: "F", published: 1915, genres: ["Classics", "Fantasy", "Literature"] }),
    book({ title: "Modern", author: "M", published: 1997, genres: ["Classics", "Contemporary"] }),
    book({ title: "Reprint", author: "S C", published: 2017, genres: ["Romance", "Classics"] }),
    book({ title: "First edition", author: "S C", published: 1926, genres: ["Classics"] }),
  ], 9);
  const on = (key: string): string[] =>
    (shelves.find((shelf) => shelf.key === key)?.examples ?? []).map(({ title }) => title).toSorted();
  assert.deepEqual(on("classics"), ["Dickens", "First edition", "Jekyll", "Kafka", "Reprint"]);
  assert.deepEqual(on("thrillers"), ["Christie"]);
  assert.deepEqual(on("horror"), ["The Shining"]);
  assert.deepEqual(on("literary"), ["Modern"]);
});

test("era and rating bands cover every placed book once, best-known first", () => {
  const eras = eraBands([
    book({ title: "Old", published: 125, ratingsCount: 5 }),
    book({ title: "Known", published: 2012, ratingsCount: 900 }),
    book({ title: "Obscure", published: 2015, ratingsCount: 10 }),
    book({ title: "Undated", published: null }),
  ]);
  assert.equal(eras.length, 8);
  assert.deepEqual([eras[0]?.from, eras[0]?.to, eras[0]?.count], [null, 1900, 1]);
  assert.deepEqual(
    eras[6]?.examples.map((entry) => entry.title),
    ["Known", "Obscure"],
  );
  assert.equal(
    eras.reduce((sum, band) => sum + band.count, 0),
    3,
  );

  const ratings = ratingBands([
    book({ averageRating: 3.2 }),
    book({ averageRating: 4.5 }),
    book({ averageRating: 4.9, ratingsCount: 3 }),
  ]);
  assert.deepEqual(
    ratings.map((band) => band.count),
    [1, 0, 0, 0, 0, 1],
  );
});

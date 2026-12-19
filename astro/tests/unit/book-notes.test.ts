import test from "node:test";
import assert from "node:assert/strict";

import { bookNotesSchema, featuredBooksSchema } from "../../src/lib/content-schema.ts";
import featuredJson from "../../src/data/site-content/featured-books.json" with { type: "json" };
import notesJson from "../../src/data/site-content/book-notes.json" with { type: "json" };

const featured = featuredBooksSchema.parse(featuredJson);
const notes = bookNotesSchema.parse(notesJson);

test("every home shelf favourite has a note in every language", () => {
  const missing = featured.books.filter((name) => notes.books[name] === undefined);
  assert.deepEqual(missing, [], `add these to book-notes.json: ${missing.join(", ")}`);
});

test("every note belongs to a home shelf favourite", () => {
  const stray = Object.keys(notes.books).filter((name) => !featured.books.includes(name));
  assert.deepEqual(stray, [], `book-notes.json has notes for books not in featured-books.json: ${stray.join(", ")}`);
});

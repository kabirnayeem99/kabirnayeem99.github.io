import test from "node:test";
import assert from "node:assert/strict";

import { groupArrivals, sharpCoverUrl } from "../../src/lib/live-shelf.ts";

test("new books above the first dated one are recent, later ones undated", () => {
  assert.deepEqual(
    groupArrivals(["new", "recent", "newer", "dated", "old"], new Set(["recent", "dated"]), new Set(["dated"])),
    { recent: ["new", "newer"], undated: ["old"] },
  );
});

test("with no dated book to compare against, new books are undated", () => {
  assert.deepEqual(groupArrivals(["a", "b"], new Set(["b"]), new Set()), { recent: [], undated: ["a"] });
});

test("thumbnail covers become full-size ones; other URLs are left alone", () => {
  assert.equal(sharpCoverUrl("https://x.com/books/1l/2._SX98_.jpg"), "https://x.com/books/1l/2._SY475_.jpg");
  assert.equal(sharpCoverUrl("https://x.com/books/1l/2.jpg"), "https://x.com/books/1l/2.jpg");
});

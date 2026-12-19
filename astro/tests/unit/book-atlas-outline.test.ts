import test from "node:test";
import assert from "node:assert/strict";

import { outlineLength } from "../../src/lib/book-atlas.ts";

test("outlineLength adds up absolute and relative lines and closes each shape", () => {
  assert.equal(outlineLength("M0 0L3 4l3 4z"), 20);
  assert.equal(outlineLength("M0 0l3 4 3 4"), 10);
  assert.equal(outlineLength("M0 0L0 1M10 10l0 2"), 3);
  assert.equal(outlineLength(""), 0);
});

import test from "node:test";
import assert from "node:assert/strict";

import { outlineLength, washesAt } from "../../src/lib/book-atlas.ts";

test("outlineLength adds up absolute and relative lines and closes each shape", () => {
  assert.equal(outlineLength("M0 0L3 4l3 4z"), 20);
  assert.equal(outlineLength("M0 0l3 4 3 4"), 10);
  assert.equal(outlineLength("M0 0L0 1M10 10l0 2"), 3);
  assert.equal(outlineLength(""), 0);
});

test("washes keep only the country outlines a place falls in or near", () => {
  const square = "M0 0l10 0 0 10-10 0z";
  const far = "M100 100l10 0 0 10-10 0z";
  assert.equal(washesAt(square + far, [[5, 5]]), square);
  assert.equal(washesAt(square + far, [[112, 112]]), far);
  assert.equal(washesAt(square + far, [[50, 50]]), "");
});

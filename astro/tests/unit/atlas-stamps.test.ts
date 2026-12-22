import test from "node:test";
import assert from "node:assert/strict";

import goodreadsSnapshot from "../../src/data/site-content/goodreads-snapshot.json" with { type: "json" };
import { overlaps, placeStamps } from "../../src/lib/atlas-stamps.ts";
import { ATLAS_HEIGHT, ATLAS_INSET, ATLAS_WIDTH, buildAtlas } from "../../src/lib/book-atlas.ts";

const label = { ...ATLAS_INSET, y: ATLAS_INSET.y + ATLAS_INSET.height, height: 26 };
const around = { width: ATLAS_WIDTH, height: ATLAS_HEIGHT, inset: ATLAS_INSET, keepClear: [label] };

test("no cover on the atlas hides another, a ring or a label", () => {
  const { places } = buildAtlas(goodreadsSnapshot.books, "en");
  const stamps = placeStamps(places, around);
  assert.equal(stamps.length, places.length);
  for (const [index, stamp] of stamps.entries()) {
    const name = places[index]?.id ?? "";
    assert.ok(!overlaps(stamp, label), `${name} covers the label`);
    for (const [other, taken] of stamps.entries()) {
      if (other > index) assert.ok(!overlaps(stamp, taken), `${name} covers ${places[other]?.id ?? ""}`);
    }
    for (const { id, x, y } of places) {
      assert.ok(!overlaps(stamp, { x: x - 6, y: y - 6, width: 12, height: 12 }), `${name} covers the ring of ${id}`);
    }
  }
});

test("a stamp with room stays by its ring; crowded ones are tied to theirs", () => {
  const [alone] = placeStamps([{ x: 100, y: 60, books: [1] }], around);
  assert.equal(alone?.tie, undefined);
  const crowd = Array.from({ length: 6 }, (_, i) => ({ x: 450 + i * 4, y: 90, books: [1] }));
  assert.ok(placeStamps(crowd, around).some(({ tie }) => tie !== undefined));
});

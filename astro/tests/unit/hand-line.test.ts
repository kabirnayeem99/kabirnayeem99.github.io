import test from "node:test";
import assert from "node:assert/strict";

import { handLine, handLoop, seeded, swirl, wander } from "../../src/lib/hand-line.ts";

test("a seed always gives the same line, another seed another line", () => {
  const points = [
    [0, 0],
    [200, 10],
    [400, 0],
  ] as const;
  assert.equal(handLine(points, 7), handLine(points, 7));
  assert.notEqual(handLine(points, 7), handLine(points, 8));
  assert.equal(seeded(1)(), seeded(1)());
});

test("every shape is a path that starts with a move and holds no NaN", () => {
  for (const d of [
    handLine(
      [
        [0, 0],
        [100, 0],
      ],
      1,
    ),
    handLoop(50, 50, 20, 10, 2),
    swirl(0, 0, 30, 2.5, 3),
    wander(
      [
        [0, 0],
        [0, 300],
        [40, 600],
      ],
      4,
    ),
  ]) {
    assert.match(d, /^M-?\d/);
    assert.doesNotMatch(d, /NaN|Infinity/);
  }
});

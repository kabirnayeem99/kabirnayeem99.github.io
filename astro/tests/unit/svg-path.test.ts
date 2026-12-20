import test from "node:test";
import assert from "node:assert/strict";

import { compactPath } from "../../src/lib/svg-path.ts";

/** Every point a path visits (control points too), absolute, rounded to hundredths. */
function points(d: string): string[] {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g) ?? [];
  const arity: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, q: 4, c: 6, z: 0 };
  const out: string[] = [];
  let x = 0;
  let y = 0;
  let start = [0, 0];
  let command = "";
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i] ?? "";
    if (/[a-zA-Z]/.test(token)) {
      command = token;
      i += 1;
      if (command.toLowerCase() === "z") {
        [x, y] = [start[0] ?? 0, start[1] ?? 0];
        out.push(`z ${x.toFixed(2)} ${y.toFixed(2)}`);
        continue;
      }
    } else if (command === "m") command = "l";
    else if (command === "M") command = "L";
    const lower = command.toLowerCase();
    const relative = command === lower;
    const values = tokens.slice(i, i + (arity[lower] ?? 0)).map(Number);
    i += arity[lower] ?? 0;
    if (lower === "h") x = (relative ? x : 0) + (values[0] ?? 0);
    else if (lower === "v") y = (relative ? y : 0) + (values[0] ?? 0);
    else {
      const [ox, oy] = relative ? [x, y] : [0, 0];
      for (let k = 0; k < values.length; k += 2) out.push(`${((values[k] ?? 0) + ox).toFixed(2)} ${((values[k + 1] ?? 0) + oy).toFixed(2)}`);
      x = (values.at(-2) ?? 0) + ox;
      y = (values.at(-1) ?? 0) + oy;
    }
    if (lower === "m") start = [x, y];
    out.push(`${lower} ${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return out.map((entry) => entry.replace(/^[lm] /, "p "));
}

test("a compacted path visits exactly the same points, in no more characters", () => {
  for (const d of [
    "M130 130L130 18L133.9 18.1L137.8 18.3L141.7 18.6Z",
    "M466.9 143.3Q469.6 145.8 470.6 146.9Q471.6 148 472.9 149.4L480 150",
    "M10 10H20V30H0.5ZM5 5L6 6L7 7ZM1 1C2 2 3 3 4 4",
    "M0 0L0.5 0.5L-0.5 -0.5L10.5 0.5M3 3L3 3",
  ]) {
    const short = compactPath(d);
    assert.ok(short.length <= d.length, short);
    assert.deepEqual(points(short), points(d), short);
  }
});

test("a path it does not handle comes back as it is", () => {
  for (const d of ["M0 0A5 5 0 0 1 10 10", "M0 0l5 5", "M0.25 0L1 1", "L1 1"]) {
    assert.equal(compactPath(d), d);
  }
});

import test from "node:test";
import assert from "node:assert/strict";

import {
  metaYear,
  newestFirst,
  projectRoute,
  routePlate,
} from "../../src/lib/project-order.ts";

test("metaYear takes the latest year named", () => {
  assert.equal(metaYear("2024 - Kotlin"), 2024);
  assert.equal(metaYear("2025–2026"), 2026);
  assert.equal(metaYear("2026, started 2019"), 2026);
});

test("metaYear reads Bengali, Arabic and Urdu digits", () => {
  assert.equal(metaYear("২০২৪ - কটলিন"), 2024);
  assert.equal(metaYear("٢٠٢٢"), 2022);
  assert.equal(metaYear("۲۰۲۳ - ڈارٹ"), 2023);
});

test("metaYear gives 0 without a year, and ignores other numbers", () => {
  for (const meta of [undefined, "", "Ongoing", "20245", "API 2100", "v12"]) {
    assert.equal(metaYear(meta), 0, String(meta));
  }
});

test("newestFirst sorts by year, keeps written order for ties, and puts undated last", () => {
  const cards = [{ id: "u" }, { id: "a", meta: "2021" }, { id: "b", meta: "2026" }, { id: "c", meta: "২০২১" }];
  assert.deepEqual(
    newestFirst(cards).map((card) => card.id),
    ["b", "a", "c", "u"],
  );
  assert.deepEqual(
    cards.map((card) => card.id),
    ["u", "a", "b", "c"],
  );
  assert.deepEqual(newestFirst([]), []);
});

test("projectRoute runs newest year first, undated last, and splits each group by year", () => {
  const groups = [
    {
      title: "apps",
      items: [
        { id: "a", meta: "2026" },
        { id: "b", meta: "2021" },
      ],
    },
    { title: "sites", items: [{ id: "c", meta: "২০২৬" }, { id: "u" }] },
  ];
  const route = projectRoute(groups);
  assert.deepEqual(
    route.map((stop) => [stop.year, stop.shelves.map((shelf) => [shelf.title, shelf.items.map((item) => item.id)])]),
    [
      [
        2026,
        [
          ["apps", ["a"]],
          ["sites", ["c"]],
        ],
      ],
      [2021, [["apps", ["b"]]]],
      [0, [["sites", ["u"]]]],
    ],
  );
  assert.deepEqual(projectRoute([]), []);
});

test("routePlate leads with the first project's wide shot and keeps the rest as thumbnails", () => {
  const phone = { id: "phone", width: 360, height: 760 };
  const wide = { id: "wide", width: 960, height: 600 };
  const place = { id: "place", width: 900, height: 600, place: true };
  const later = { id: "later", width: 960, height: 492 };
  const plate = routePlate([
    { title: "none" },
    { title: "app", images: [place, phone, wide] },
    { title: "next", images: [later] },
  ]);
  assert.equal(plate?.hero.id, "wide");
  assert.equal(plate.heroOf.title, "app");
  assert.deepEqual(
    plate.thumbs.map((image) => image.id),
    ["place", "phone", "later"],
  );
  assert.equal(routePlate([{ title: "phones", images: [phone] }])?.hero.id, "phone");
  assert.equal(routePlate([{ title: "places", images: [place] }]), undefined);
  assert.equal(routePlate([]), undefined);
});

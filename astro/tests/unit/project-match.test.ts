import test from "node:test";
import assert from "node:assert/strict";

import { matchesProject, searchable } from "../../src/lib/project-match.ts";

const project = { kind: "apps", tech: ["Kotlin", "Android"], text: searchable("Al-Khair  Prayer times دَفْتَرْلِي দাফতারলি") };
const all = { search: "", kind: "", tech: "" };

test("an empty query matches everything", () => {
  assert.equal(matchesProject(project, all), true);
  assert.equal(matchesProject(project, { ...all, search: "   " }), true);
});

test("search ignores case, word order and Arabic vowel marks, and keeps Bangla vowels", () => {
  for (const search of ["KHAIR", "times prayer", "دفترلي", "دَفترلي", "দাফতারলি"]) {
    assert.equal(matchesProject(project, { ...all, search }), true, search);
  }
  assert.equal(matchesProject(project, { ...all, search: "prayer kindle" }), false);
  assert.equal(matchesProject(project, { ...all, search: "দিফতারলি" }), false);
});

test("the chips narrow together with the search", () => {
  assert.equal(matchesProject(project, { search: "khair", kind: "apps", tech: "Kotlin" }), true);
  assert.equal(matchesProject(project, { ...all, kind: "websites" }), false);
  assert.equal(matchesProject(project, { ...all, tech: "PHP" }), false);
});

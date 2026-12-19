import test from "node:test";
import assert from "node:assert/strict";

import { yearSpan } from "../../src/lib/chapter.ts";

test("yearSpan reads a job's years from its date line", () => {
  assert.equal(yearSpan("Jun 2023 - Present · Remote", "en"), "2023–");
  assert.equal(yearSpan("Oct 2022 - Sep 2023 · On-site", "en"), "2022–2023");
  assert.equal(yearSpan("Mar 2023 - Jul 2023 · Remote (Contract)", "en"), "2023");
  assert.equal(yearSpan("Ongoing", "en"), undefined);
  assert.equal(yearSpan(undefined, "en"), undefined);
});

test("yearSpan reads and writes Bengali, Arabic and Urdu digits", () => {
  assert.equal(yearSpan("অক্টোবর ২০২২ - সেপ্টেম্বর ২০২৩ · অনসাইট", "bn"), "২০২২–২০২৩");
  assert.equal(yearSpan("يُونْيُو ٢٠٢٣ - حَتَّى ٱلْآنَ · عَنْ بُعْدٍ", "ar"), "٢٠٢٣–");
  assert.equal(yearSpan("اَگَسْت ۲۰۲۱ - سِتَمْبَر ۲۰۲۲ · رِیمُوٹ (ڈینور، امریکہ)", "ur"), "۲۰۲۱–۲۰۲۲");
});

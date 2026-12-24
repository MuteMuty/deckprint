// How far a 52-card deck is from random after k riffles (src/core/randomness.ts): Bayer and Diaconis's
// published table for k = 1…10, checked against their exact formula, worked out here with BigInt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BAYER_DIACONIS, SOURCE_URL, distance, exactDistance } from "../../src/core/randomness.ts";

// Bayer & Diaconis (1992), "Trailing the dovetail shuffle to its lair", Table 1, n = 52.
const PUBLISHED = [1.0, 1.0, 1.0, 1.0, 0.924, 0.614, 0.334, 0.167, 0.085, 0.043];

test("the table is Bayer and Diaconis's, for k = 1…10", () => {
  assert.deepEqual(BAYER_DIACONIS, PUBLISHED);
  for (let k = 1; k <= 10; k++) assert.equal(distance(k), PUBLISHED[k - 1], `k = ${k}`);
});

test("a deck that hasn't been riffled is as far from random as it gets", () => {
  assert.equal(distance(0), 1);
});

test("the exact formula agrees with the published table to three places", () => {
  for (let k = 1; k <= 10; k++) {
    const d = exactDistance(k);
    assert.ok(Math.abs(d - PUBLISHED[k - 1]!) < 0.0005, `k = ${k}: ${d.toFixed(4)} against ${PUBLISHED[k - 1]}`);
  }
});

test("past the table, the distance comes from the same formula and keeps falling", () => {
  let last = distance(10);
  for (let k = 11; k <= 20; k++) {
    const d = distance(k);
    assert.equal(d, exactDistance(k));
    assert.ok(d > 0 && d < last, `k = ${k}: ${d}`);
    last = d;
  }
  // Each riffle past the table roughly halves it.
  assert.ok(Math.abs(distance(11) - 0.043 / 2) < 0.005, `${distance(11)}`);
});

test("the source is the paper itself", () => {
  assert.equal(SOURCE_URL, "https://www.stat.berkeley.edu/~aldous/157/Papers/bayer_diaconis.pdf");
});

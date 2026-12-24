// What the page says after each riffle (src/core/words.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { line, distanceText, imageTitle, shareText, sharedLine, NEVER_BEFORE, RANDOM_AT, SEVEN_NOTE } from "../../src/core/words.ts";

test("a new deck is in order", () => {
  assert.equal(line(0), "A new deck, in order.");
});

test("the first riffles are still very ordered", () => {
  assert.equal(line(1), "Riffles: 1. Still very ordered.");
  assert.equal(line(2), "Riffles: 2. Still very ordered.");
  assert.equal(line(3), "Riffles: 3. Still very ordered.");
});

test("then it mixes, step by step", () => {
  assert.equal(line(4), "Riffles: 4. Still ordered.");
  assert.equal(line(5), "Riffles: 5. Starting to mix.");
  assert.equal(line(6), "Riffles: 6. Nearly random.");
});

test("from seven riffles on, the order has almost certainly never existed before", () => {
  assert.equal(RANDOM_AT, 7);
  assert.equal(NEVER_BEFORE, "This order has almost certainly never existed before (52! ≈ 8×10⁶⁷).");
  for (const k of [7, 8, 12, 40]) assert.equal(line(k), `Riffles: ${k}. ${NEVER_BEFORE}`);
});

test("the distance from random, as the table gives it, with three places", () => {
  assert.equal(distanceText(0), "1.000");
  assert.equal(distanceText(1), "1.000");
  assert.equal(distanceText(5), "0.924");
  assert.equal(distanceText(7), "0.334");
  assert.equal(distanceText(10), "0.043");
  // Past the table, still three places, and never shown as zero.
  assert.equal(distanceText(11), "0.022");
  assert.equal(distanceText(30), "< 0.001");
});

test("a deck from a link says who shuffled it and how far, once, with the same words as the line", () => {
  assert.equal(sharedLine(1), "Someone shuffled this deck once. Still very ordered.");
  assert.equal(sharedLine(3), "Someone shuffled this deck 3 times. Still very ordered.");
  assert.equal(sharedLine(5), "Someone shuffled this deck 5 times. Starting to mix.");
  assert.equal(sharedLine(6), "Someone shuffled this deck 6 times. Nearly random.");
  assert.equal(sharedLine(7), "Someone shuffled this deck 7 times. It has almost certainly never existed before.");
  assert.equal(sharedLine(40), "Someone shuffled this deck 40 times. It has almost certainly never existed before.");
});

test("the share picture's heading and the text sent with the link", () => {
  assert.equal(imageTitle(1), "Riffled once");
  assert.equal(imageTitle(7), "Riffled 7 times");
  assert.equal(shareText(1), "I riffled this deck once. Riffle it on from here.");
  assert.equal(shareText(4), "I riffled this deck 4 times. Riffle it on from here.");
  assert.equal(shareText(7), "I riffled this deck 7 times. It has almost certainly never existed before.");
});

test("from seven riffles, the distance note says once that seven is enough, and the line above doesn't repeat it", () => {
  assert.equal(SEVEN_NOTE, "By their measure, seven riffles makes a deck of 52 random.");
  assert.doesNotMatch(line(7), /seven|random/i);
});

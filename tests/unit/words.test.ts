// What the page says after each riffle (src/core/words.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { line, distanceText, imageTitle, judgedRiffles, pictureName, shareText, sharedLine, MIXED_RISING, NEVER_BEFORE, RANDOM_AT, SEVEN_NOTE } from "../../src/core/words.ts";
import { freshDeck, riffle, risingSequences, seeded } from "../../src/core/riffle.ts";

/** A well-mixed deck's rising sequences: what an honest seven riffles leaves. */
const MIXED = 26;

test("a new deck is in order", () => {
  assert.equal(line(0, MIXED), "A new deck, in order.");
});

test("the first riffles are still very ordered", () => {
  assert.equal(line(1, MIXED), "Riffles: 1. Still very ordered.");
  assert.equal(line(2, MIXED), "Riffles: 2. Still very ordered.");
  assert.equal(line(3, MIXED), "Riffles: 3. Still very ordered.");
});

test("then it mixes, step by step", () => {
  assert.equal(line(4, MIXED), "Riffles: 4. Still ordered.");
  assert.equal(line(5, MIXED), "Riffles: 5. Starting to mix.");
  assert.equal(line(6, MIXED), "Riffles: 6. Nearly random.");
});

test("from seven riffles on, the order has almost certainly never existed before", () => {
  assert.equal(RANDOM_AT, 7);
  assert.equal(NEVER_BEFORE, "This order has almost certainly never existed before (52! ≈ 8×10⁶⁷).");
  for (const k of [7, 8, 12, 40]) assert.equal(line(k, MIXED), `Riffles: ${k}. ${NEVER_BEFORE}`);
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
  assert.equal(sharedLine(1, MIXED), "Someone shuffled this deck once. Still very ordered.");
  assert.equal(sharedLine(3, MIXED), "Someone shuffled this deck 3 times. Still very ordered.");
  assert.equal(sharedLine(5, MIXED), "Someone shuffled this deck 5 times. Starting to mix.");
  assert.equal(sharedLine(6, MIXED), "Someone shuffled this deck 6 times. Nearly random.");
  assert.equal(sharedLine(7, MIXED), "Someone shuffled this deck 7 times. It has almost certainly never existed before.");
  assert.equal(sharedLine(40, MIXED), "Someone shuffled this deck 40 times. It has almost certainly never existed before.");
});

test("the share picture's heading and the text sent with the link", () => {
  assert.equal(imageTitle(1, 2), "Riffled once");
  assert.equal(imageTitle(7, MIXED), "Riffled 7 times");
  assert.equal(imageTitle(40, MIXED), "Riffled 40 times");
  assert.equal(pictureName(1, 2), "deckprint-1-riffle.png");
  assert.equal(pictureName(7, MIXED), "deckprint-7-riffles.png");
  assert.equal(shareText(1, MIXED), "I riffled this deck once. Riffle it on from here.");
  assert.equal(shareText(4, MIXED), "I riffled this deck 4 times. Riffle it on from here.");
  assert.equal(shareText(7, MIXED), "I riffled this deck 7 times. It has almost certainly never existed before.");
});

test("from seven riffles, the distance note says once that seven is enough, and the line above doesn't repeat it", () => {
  assert.equal(SEVEN_NOTE, "By their measure, seven riffles makes a deck of 52 random.");
  assert.doesNotMatch(line(7, MIXED), /seven|random/i);
});

test("a deck is judged by its own order: its riffle count stands unless it claims seven or more for a tidy deck", () => {
  assert.equal(MIXED_RISING, 17, "more rising sequences than four riffles can make (2^4 = 16)");
  // Under seven, or mixed enough, the count stands.
  for (const k of [0, 1, 3, 6]) assert.equal(judgedRiffles(k, 2 ** Math.min(k, 4)), k);
  for (const k of [7, 8, 40, 9999]) for (const r of [17, 26, 40]) assert.equal(judgedRiffles(k, r), k);
  // A claim of seven or more with too few rising sequences: the fewest riffles that could make the order.
  for (const k of [7, 9, 9999]) {
    assert.equal(judgedRiffles(k, 1), 0, "a deck in factory order");
    assert.equal(judgedRiffles(k, 2), 1);
    assert.equal(judgedRiffles(k, 3), 2);
    assert.equal(judgedRiffles(k, 8), 3);
    assert.equal(judgedRiffles(k, 16), 4);
  }
});

test("a factory-order or nearly fresh deck never gets the never-existed card, whatever riffle count it carries", () => {
  for (const k of [7, 8, 12, 40, 9999]) {
    for (const r of [1, 2, 5, 16]) {
      assert.doesNotMatch(sharedLine(k, r), /never existed/, `sharedLine(${k}, ${r})`);
      assert.doesNotMatch(line(k, r), /never existed/, `line(${k}, ${r})`);
      assert.doesNotMatch(shareText(k, r), /never existed/, `shareText(${k}, ${r})`);
      assert.ok(judgedRiffles(k, r) < RANDOM_AT);
    }
  }
  assert.equal(sharedLine(9, 1), "Someone shuffled this deck 9 times. Still in order.");
  assert.equal(line(9, 1), "Riffles: 9. Still in order.");
  assert.equal(sharedLine(9, 12), "Someone shuffled this deck 9 times. Still ordered.");
});

test("the words sent with a tidy deck go by its order too, and an honest count keeps its words", () => {
  for (const k of [7, 9, 9999]) {
    assert.equal(shareText(k, 1), "This deck is still in order. Riffle it on from here.", `a deck in factory order claiming ${k}`);
    assert.equal(shareText(k, 2), "This deck looks riffled once. Riffle it on from here.");
    assert.equal(shareText(k, 16), "This deck looks riffled 4 times. Riffle it on from here.");
  }
  assert.equal(shareText(8, MIXED), "I riffled this deck 8 times. It has almost certainly never existed before.");
  assert.equal(shareText(8, MIXED_RISING), "I riffled this deck 8 times. It has almost certainly never existed before.");
  // Under seven riffles a count is never second-guessed, however tidy the deck.
  assert.equal(shareText(4, 1), "I riffled this deck 4 times. Riffle it on from here.");
});

test("the share picture goes by the deck's order too: a tidy deck claiming seven riffles or more isn't titled with the claim", () => {
  for (const k of [7, 9, 9999]) {
    assert.equal(imageTitle(k, 1), "Still in order", `a deck in factory order claiming ${k}`);
    assert.equal(imageTitle(k, 2), "Riffled once");
    assert.equal(imageTitle(k, 16), "Riffled 4 times");
    assert.equal(pictureName(k, 1), "deckprint-0-riffles.png");
    assert.equal(pictureName(k, 16), "deckprint-4-riffles.png");
  }
});

test("a deck honestly riffled seven times or more keeps its never-existed card", () => {
  const rng = seeded(171);
  for (let run = 0; run < 2000; run++) {
    let deck = freshDeck();
    for (let i = 0; i < RANDOM_AT; i++) deck = riffle(deck, rng).deck;
    assert.equal(judgedRiffles(RANDOM_AT, risingSequences(deck)), RANDOM_AT, `run ${run}: ${risingSequences(deck)} rising sequences`);
  }
});

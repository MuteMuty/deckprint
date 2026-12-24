// The cards' rainbow (src/core/colour.ts): one smooth sweep of hue from the top card to the bottom one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cardColour, cardHue } from "../../src/core/colour.ts";

test("hues sweep evenly from red to violet, without coming back round to red", () => {
  const hues = Array.from({ length: 52 }, (_, i) => cardHue(i));
  assert.equal(hues[0], 20);
  assert.equal(hues[51], 320);
  for (let i = 1; i < 52; i++) assert.ok(Math.abs(hues[i]! - hues[i - 1]! - 300 / 51) < 1e-9);
});

test("each card's colour is one OKLCH colour, the same lightness and chroma for every card", () => {
  assert.equal(cardColour(0), "oklch(0.7 0.15 20)");
  assert.match(cardColour(51), /^oklch\(0\.7 0\.15 320\)$/);
  assert.equal(new Set(Array.from({ length: 52 }, (_, i) => cardColour(i))).size, 52);
});

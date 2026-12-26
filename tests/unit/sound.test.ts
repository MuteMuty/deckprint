// The riffle's sound (src/core/sound.ts): one soft click per card as it drops into the fan, timed to the
// animation (src/ui/deck.ts uses the same timing); nothing before the visitor's first gesture or while
// muted; one short sound under reduced motion.
import { test } from "node:test";
import assert from "node:assert/strict";
import { RIFFLE_MS, dropStart, DROP, clickAt, riffleSounds } from "../../src/core/sound.ts";

const on = { unlocked: true, muted: false, reduced: false };

test("the drop timing: cards fall one after another, top card first, inside the riffle", () => {
  assert.equal(RIFFLE_MS, 1000);
  for (let i = 1; i < 52; i++) assert.ok(dropStart(i, 52) > dropStart(i - 1, 52));
  assert.equal(dropStart(0, 52), 0.32);
  assert.ok(Math.abs(dropStart(51, 52) - 0.77) < 1e-9);
  assert.ok(dropStart(51, 52) + DROP <= 1, "the last card lands before the riffle ends");
});

test("one click per card, each as its card lands during the interleave, in order", () => {
  const s = riffleSounds(on, 52);
  assert.equal(s.length, 52);
  assert.ok(s.every((x) => x.kind === "click"));
  s.forEach((x, i) => {
    assert.equal(x.at, clickAt(i, 52));
    // While the card is dropping: after it starts to fall, by the time it lands.
    assert.ok(x.at > dropStart(i, 52) * RIFFLE_MS && x.at <= (dropStart(i, 52) + DROP) * RIFFLE_MS, `card ${i} at ${x.at} ms`);
    if (i) assert.ok(x.at > s[i - 1]!.at);
  });
  assert.ok(s.at(-1)!.at < RIFFLE_MS);
});

test("nothing plays before the first gesture, or while muted", () => {
  assert.deepEqual(riffleSounds({ ...on, unlocked: false }, 52), []);
  assert.deepEqual(riffleSounds({ ...on, muted: true }, 52), []);
  assert.deepEqual(riffleSounds({ unlocked: false, muted: true, reduced: true }, 52), []);
  assert.deepEqual(riffleSounds({ ...on, muted: true, reduced: true }, 52), []);
});

test("reduced motion gets one short sound, at once, instead of the full run", () => {
  assert.deepEqual(riffleSounds({ ...on, reduced: true }, 52), [{ kind: "brush", at: 0 }]);
});

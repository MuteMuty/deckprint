// A press on the deck (src/core/gesture.ts): a tap or click riffles when it lifts, a swipe riffles the
// moment it has moved far enough, and one press never riffles twice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Gesture, SWIPE_PX } from "../../src/core/gesture.ts";

function setup() {
  let riffles = 0;
  const g = new Gesture(() => riffles++);
  return { g, count: () => riffles };
}

test("a tap riffles once, when it lifts", () => {
  const { g, count } = setup();
  g.down(1, 100, 100);
  assert.equal(count(), 0);
  g.move(1, 103, 101);
  assert.equal(count(), 0, "a little wobble isn't a swipe");
  g.up(1);
  assert.equal(count(), 1);
});

test("a swipe riffles as soon as it has moved far enough, in any direction, and not again on lifting", () => {
  for (const [dx, dy] of [[SWIPE_PX + 1, 0], [-(SWIPE_PX + 1), 0], [0, SWIPE_PX + 1], [SWIPE_PX, SWIPE_PX]]) {
    const { g, count } = setup();
    g.down(7, 50, 50);
    g.move(7, 50 + dx! / 2, 50 + dy! / 2);
    assert.equal(count(), 0);
    g.move(7, 50 + dx!, 50 + dy!);
    assert.equal(count(), 1, `${dx}, ${dy}`);
    g.move(7, 50 + 3 * dx!, 50 + 3 * dy!);
    g.up(7);
    assert.equal(count(), 1);
  }
});

test("a cancelled press (the browser took it over) does nothing", () => {
  const { g, count } = setup();
  g.down(1, 0, 0);
  g.cancel(1);
  g.up(1);
  assert.equal(count(), 0);
});

test("a second finger is ignored while the first is down", () => {
  const { g, count } = setup();
  g.down(1, 0, 0);
  g.down(2, 10, 10);
  g.up(2);
  assert.equal(count(), 0);
  g.up(1);
  assert.equal(count(), 1);
});

test("moves and lifts with no press before them do nothing", () => {
  const { g, count } = setup();
  g.move(1, 500, 500);
  g.up(1);
  assert.equal(count(), 0);
});

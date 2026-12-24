// Deckprint's usage events (lab#71): when the lab's shared script may load (src/analytics.ts), the
// allow-list, and which events a riffle sends (src/analytics-events.ts). Nothing about the deck is sent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isProduction, optedOut, shouldLoad, SCRIPT } from "../../src/analytics.ts";
import { EVENTS, PROJECT, PlayEvents } from "../../src/analytics-events.ts";

const none = { nav: {}, win: {} };

test("the shared script comes from the hub, by its absolute address", () => {
  assert.equal(SCRIPT, "https://lab.brightloopapps.com/analytics/v1.js");
});

test("only *.brightloopapps.com counts as production", () => {
  assert.equal(isProduction("deckprint.brightloopapps.com"), true);
  assert.equal(isProduction("localhost"), false);
  assert.equal(isProduction("deckprint.erik.workers.dev"), false);
  assert.equal(isProduction("brightloopapps.com.example.org"), false);
  assert.equal(isProduction("evilbrightloopapps.com"), false);
});

test("Do Not Track (either spelling) and Global Privacy Control opt out", () => {
  assert.equal(optedOut({}, {}), false);
  assert.equal(optedOut({ doNotTrack: "1" }, {}), true);
  assert.equal(optedOut({ doNotTrack: "yes" }, {}), true);
  assert.equal(optedOut({}, { doNotTrack: "1" }), true);
  assert.equal(optedOut({ globalPrivacyControl: true }, {}), true);
  assert.equal(shouldLoad("deckprint.brightloopapps.com", none.nav, none.win), true);
  assert.equal(shouldLoad("localhost", none.nav, none.win), false);
  assert.equal(shouldLoad("deckprint.brightloopapps.com", { doNotTrack: "1" }, {}), false);
});

test("the allow-list: a pageview, the first riffle, a deck riffled seven times, and how a deck was shared", () => {
  assert.equal(PROJECT, "deckprint");
  assert.deepEqual(EVENTS, { $pageview: {}, play_started: {}, play_finished: {}, deck_shared: { method: ["share", "copy", "download"] } });
});

test("play_started on the first riffle and play_finished at seven, each once per page load, resets included", () => {
  const sent: string[] = [];
  const events = new PlayEvents((name) => sent.push(name));
  for (let k = 1; k <= 9; k++) events.riffled(k);
  assert.deepEqual(sent, ["play_started", "play_finished"]);
  // A reset starts the count again, but nothing is sent twice.
  for (let k = 1; k <= 8; k++) events.riffled(k);
  assert.deepEqual(sent, ["play_started", "play_finished"]);
});

test("play_finished waits for the seventh riffle", () => {
  const sent: string[] = [];
  const events = new PlayEvents((name) => sent.push(name));
  for (let k = 1; k <= 6; k++) events.riffled(k);
  assert.deepEqual(sent, ["play_started"]);
  events.riffled(7);
  assert.deepEqual(sent, ["play_started", "play_finished"]);
});

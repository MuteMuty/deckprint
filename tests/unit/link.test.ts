// A deck in a link (src/core/link.ts): the order as a Lehmer code, one number below 52!, written in 38
// URL-safe characters, and the riffle count before it. Every order round-trips, and anything that isn't a
// deck reads as no deck at all.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ALPHABET, ORDER_LENGTH, MAX_RIFFLES, decodeOrder, encodeOrder, fromFragment, toFragment } from "../../src/core/link.ts";
import { freshDeck, riffle, risingSequences, seeded } from "../../src/core/riffle.ts";

/** A uniformly random order (Fisher–Yates), from a seeded generator. */
function shuffled(rng: () => number): number[] {
  const d = freshDeck();
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [d[i], d[j]] = [d[j]!, d[i]!];
  }
  return d;
}

test("the order takes 38 URL-safe characters: 52! needs 226 bits, and each character holds 6", () => {
  assert.equal(ORDER_LENGTH, 38);
  assert.ok(ORDER_LENGTH <= 40);
  assert.equal(ALPHABET.length, 64);
  assert.match(ALPHABET, /^[A-Za-z0-9_-]{64}$/);
  assert.equal(new Set(ALPHABET).size, 64);
});

test("a new deck is the number 0, and the reversed deck the largest, 52! - 1", () => {
  assert.equal(encodeOrder(freshDeck()), "A".repeat(38));
  assert.deepEqual(decodeOrder("A".repeat(38)), freshDeck());
  const reversed = freshDeck().reverse();
  const code = encodeOrder(reversed);
  assert.equal(code.length, 38);
  assert.deepEqual(decodeOrder(code), reversed);
  // 52! - 1 in base 64, as BigInt works it out.
  let f = 1n;
  for (let i = 2n; i <= 52n; i++) f *= i;
  let n = f - 1n;
  let want = "";
  for (let i = 0; i < 38; i++) {
    want = ALPHABET[Number(n % 64n)] + want;
    n /= 64n;
  }
  assert.equal(code, want);
});

test("10,000 random orders each come back exactly, every code 38 characters from the alphabet", () => {
  const rng = seeded(52);
  const seen = new Set<string>();
  for (let t = 0; t < 10_000; t++) {
    const deck = shuffled(rng);
    const code = encodeOrder(deck);
    assert.equal(code.length, 38);
    assert.match(code, /^[A-Za-z0-9_-]{38}$/);
    assert.deepEqual(decodeOrder(code), deck);
    seen.add(code);
  }
  assert.equal(seen.size, 10_000, "two different orders gave the same code");
});

test("riffled decks round-trip too, one swap apart decks get different codes", () => {
  const rng = seeded(7);
  let deck = freshDeck();
  for (let k = 1; k <= 12; k++) {
    deck = riffle(deck, rng).deck;
    assert.deepEqual(decodeOrder(encodeOrder(deck)), deck);
  }
  const swapped = freshDeck();
  [swapped[50], swapped[51]] = [51, 50];
  assert.notEqual(encodeOrder(swapped), encodeOrder(freshDeck()));
  assert.deepEqual(decodeOrder(encodeOrder(swapped)), swapped);
});

test("only a deck of the 52 cards, each once, can be written down", () => {
  assert.throws(() => encodeOrder(freshDeck(51)));
  assert.throws(() => encodeOrder([...freshDeck(), 52]));
  const repeated = freshDeck();
  repeated[3] = 4;
  assert.throws(() => encodeOrder(repeated), /each card once/);
  const outside = freshDeck();
  outside[0] = 52;
  assert.throws(() => encodeOrder(outside));
  assert.throws(() => encodeOrder(freshDeck().map((c) => c + 0.5)));
});

test("a code of the wrong length, with a character outside the alphabet, or at 52! and above is no deck", () => {
  const good = encodeOrder(shuffled(seeded(1)));
  assert.equal(decodeOrder(good.slice(1)), null, "too short");
  assert.equal(decodeOrder(good + "A"), null, "too long");
  assert.equal(decodeOrder(""), null);
  for (const bad of ["=", "+", "/", ".", " ", "é", "%"]) assert.equal(decodeOrder(bad + good.slice(1)), null, `with ${bad}`);
  // 52! itself and the largest 38 characters can hold are past the last order.
  let f = 1n;
  for (let i = 2n; i <= 52n; i++) f *= i;
  let n = f;
  let at = "";
  for (let i = 0; i < 38; i++) {
    at = ALPHABET[Number(n % 64n)] + at;
    n /= 64n;
  }
  assert.equal(decodeOrder(at), null, "52! is out of range");
  assert.equal(decodeOrder("_".repeat(38)), null, "64^38 - 1 is out of range");
});

test("random strings of 38 characters are either no deck or a true order of the 52 cards", () => {
  const rng = seeded(2024);
  let decks = 0;
  for (let t = 0; t < 2000; t++) {
    let s = "";
    for (let i = 0; i < 38; i++) s += ALPHABET[Math.floor(rng() * 64)];
    const d = decodeOrder(s);
    if (!d) continue;
    decks++;
    assert.deepEqual([...d].sort((a, b) => a - b), freshDeck(), "a decoded deck isn't the 52 cards once each");
    assert.equal(encodeOrder(d), s);
  }
  // 52! / 64^38 is about 0.19: some codes are decks, most aren't.
  assert.ok(decks > 200 && decks < 600, `${decks} of 2000 random codes were decks`);
});

test("the fragment: the riffle count, a dot, then the order, and back", () => {
  const rng = seeded(3);
  let deck = freshDeck();
  for (let k = 1; k <= 9; k++) {
    deck = riffle(deck, rng).deck;
    const frag = toFragment(deck, k);
    assert.match(frag, new RegExp(`^${k}\\.[A-Za-z0-9_-]{38}$`));
    assert.deepEqual(fromFragment(frag), { deck, riffles: k });
    assert.deepEqual(fromFragment(`#${frag}`), { deck, riffles: k }, "with the hash sign, as location.hash gives it");
  }
  assert.equal(toFragment(deck, 123).split(".")[0], "123");
});

test("a fragment that isn't a riffled deck is no deck, quietly", () => {
  const rng = seeded(4);
  let deck = freshDeck();
  for (let k = 0; k < 7; k++) deck = riffle(deck, rng).deck;
  const order = encodeOrder(deck);
  for (const bad of [
    "",
    "#",
    "#7",
    "#7.",
    `#${order}`,
    `#.${order}`,
    `#7${order}`,
    `#7.${order}A`,
    `#7.${order.slice(1)}`,
    `#7.${order.slice(1)}=`,
    `#07.${order}`,
    `#-7.${order}`,
    `#7.5.${order}`,
    `#x.${order}`,
    `# 7.${order}`,
    `#7.${order}&utm=1`,
    `#0.${order}`,
    `#0.${"A".repeat(38)}`,
    `#${MAX_RIFFLES + 1}.${order}`,
    `#1e3.${order}`,
    "#%E2%9C%93",
    "#<script>",
  ]) {
    assert.equal(fromFragment(bad), null, JSON.stringify(bad));
  }
  assert.deepEqual(fromFragment(`#${MAX_RIFFLES}.${order}`), { deck, riffles: MAX_RIFFLES });
});

test("a deck with more rising sequences than its riffles could make is a tampered link: no deck", () => {
  // k riffles leave at most 2^k rising sequences, so one riffle can't give a deck with three.
  const three = [...freshDeck().slice(34), ...freshDeck().slice(17, 34), ...freshDeck().slice(0, 17)];
  assert.equal(risingSequences(three), 3);
  assert.equal(fromFragment(`1.${encodeOrder(three)}`), null);
  assert.deepEqual(fromFragment(`2.${encodeOrder(three)}`), { deck: three, riffles: 2 });
  // A reversed deck has 52 rising sequences: it takes at least six riffles to get there.
  const reversed = freshDeck().reverse();
  assert.equal(fromFragment(`5.${encodeOrder(reversed)}`), null);
  assert.deepEqual(fromFragment(`6.${encodeOrder(reversed)}`), { deck: reversed, riffles: 6 });
  // A new deck after a riffle is unlikely but possible.
  assert.deepEqual(fromFragment(`1.${"A".repeat(38)}`), { deck: freshDeck(), riffles: 1 });
});

test("the fragment can only be written for a deck that has been riffled, up to the most a link holds", () => {
  assert.throws(() => toFragment(freshDeck(), 0));
  assert.throws(() => toFragment(freshDeck(), MAX_RIFFLES + 1));
  assert.throws(() => toFragment(freshDeck(), 2.5));
});

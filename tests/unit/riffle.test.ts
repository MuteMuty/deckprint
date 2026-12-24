// The Gilbert–Shannon–Reeds riffle (src/core/riffle.ts): the cut follows Binomial(52, ½), cards drop
// from each pile in proportion to its size, and k riffles leave at most 2^k rising sequences.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DECK_SIZE, freshDeck, riffle, risingSequences, seeded, type Rng } from "../../src/core/riffle.ts";

const N = 10_000;

test("a fresh deck is the 52 cards in order, with exactly one rising sequence", () => {
  const deck = freshDeck();
  assert.equal(DECK_SIZE, 52);
  assert.deepEqual(deck, Array.from({ length: 52 }, (_, i) => i));
  assert.equal(risingSequences(deck), 1);
});

test("risingSequences counts the runs of consecutive cards that are still in order", () => {
  assert.equal(risingSequences([0, 1, 2, 3]), 1);
  assert.equal(risingSequences([3, 2, 1, 0]), 4);
  // 0 and 1 are in order, 2 sits before 1: two runs, {0, 1} and {2, 3}.
  assert.equal(risingSequences([2, 0, 3, 1]), 2);
  assert.equal(risingSequences([0, 2, 1, 3]), 2);
  assert.equal(risingSequences([]), 0);
});

test("seeded gives the same numbers for the same seed, all in [0, 1)", () => {
  const a = seeded(7);
  const b = seeded(7);
  for (let i = 0; i < 1000; i++) {
    const x = a();
    assert.equal(x, b());
    assert.ok(x >= 0 && x < 1);
  }
  assert.notEqual(seeded(1)(), seeded(2)());
});

test("a riffle returns a permutation of the deck and keeps each pile's own order", () => {
  const rng = seeded(1);
  let deck = freshDeck();
  for (let k = 0; k < 200; k++) {
    const before = deck;
    const r = riffle(before, rng);
    assert.equal(r.deck.length, 52);
    assert.deepEqual([...r.deck].sort((x, y) => x - y), freshDeck());
    const top = before.slice(0, r.cut);
    const bottom = before.slice(r.cut);
    assert.deepEqual(r.deck.filter((c) => top.includes(c)), top, "the top pile's order");
    assert.deepEqual(r.deck.filter((c) => bottom.includes(c)), bottom, "the bottom pile's order");
    // `from` says which pile each card of the result came from.
    assert.equal(r.from.length, 52);
    assert.deepEqual(r.deck.filter((_, i) => r.from[i] === 0), top);
    assert.deepEqual(r.deck.filter((_, i) => r.from[i] === 1), bottom);
    deck = r.deck;
  }
});

test("the cut follows Binomial(52, ½): over 10,000 riffles, its mean, variance and histogram", () => {
  const rng = seeded(2026);
  const counts = new Array<number>(53).fill(0);
  let sum = 0;
  let sq = 0;
  for (let i = 0; i < N; i++) {
    const { cut } = riffle(freshDeck(), rng);
    counts[cut]!++;
    sum += cut;
    sq += cut * cut;
  }
  const mean = sum / N;
  const variance = sq / N - mean * mean;
  // Binomial(52, ½): mean 26, variance 13. Standard errors: 0.036 and about 0.18.
  assert.ok(Math.abs(mean - 26) < 0.15, `mean ${mean}`);
  assert.ok(Math.abs(variance - 13) < 0.8, `variance ${variance}`);

  // Chi-square against the binomial's probabilities, the tails pooled so each bin expects at least 5.
  const choose = (n: number, k: number) => { let c = 1; for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i; return c; };
  const p = Array.from({ length: 53 }, (_, k) => choose(52, k) / 2 ** 52);
  const bins: { seen: number; expected: number }[] = [];
  let pending = { seen: 0, expected: 0 };
  for (let k = 0; k <= 52; k++) {
    pending.seen += counts[k]!;
    pending.expected += p[k]! * N;
    if (pending.expected >= 5 && p.slice(k + 1).reduce((a, b) => a + b, 0) * N >= 5) {
      bins.push(pending);
      pending = { seen: 0, expected: 0 };
    }
  }
  bins[bins.length - 1]!.seen += pending.seen;
  bins[bins.length - 1]!.expected += pending.expected;
  const chi2 = bins.reduce((s, b) => s + (b.seen - b.expected) ** 2 / b.expected, 0);
  const df = bins.length - 1;
  // About 20 degrees of freedom: the 99.9th percentile is under 50.
  assert.ok(df >= 15 && df <= 25, `df ${df}`);
  assert.ok(chi2 < 50, `chi-square ${chi2.toFixed(1)} on ${df} degrees of freedom`);
});

test("the interleave drops from each pile in proportion to its remaining size", () => {
  // Every drop over 10,000 riffles: the share taken from the top pile, grouped by the top pile's
  // share of the cards left, matches that share.
  const rng = seeded(99);
  const groups = Array.from({ length: 10 }, () => ({ drops: 0, fromTop: 0, expected: 0 }));
  for (let i = 0; i < N; i++) {
    const r = riffle(freshDeck(), rng);
    let top = r.cut;
    let bottom = 52 - r.cut;
    for (const pile of r.from) {
      if (top > 0 && bottom > 0) {
        const share = top / (top + bottom);
        const g = groups[Math.min(9, Math.floor(share * 10))]!;
        g.drops++;
        g.expected += share;
        if (pile === 0) g.fromTop++;
      }
      if (pile === 0) top--;
      else bottom--;
    }
    assert.equal(top, 0);
    assert.equal(bottom, 0);
  }
  for (const [i, g] of groups.entries()) {
    if (g.drops < 2000) continue;
    const seen = g.fromTop / g.drops;
    const want = g.expected / g.drops;
    assert.ok(Math.abs(seen - want) < 0.015, `share ${i / 10}–${(i + 1) / 10}: ${seen.toFixed(3)} from the top pile, expected ${want.toFixed(3)}`);
  }
});

test("the first drop, from piles of 30 and 22, comes from the 30 about 30/52 of the time", () => {
  // A fixed cut: a stand-in rng whose first 52 draws make the cut, then the real draws.
  const rng = seeded(5);
  let fromBig = 0;
  for (let i = 0; i < N; i++) {
    let n = 0;
    const fixedCut: Rng = () => (n++ < 52 ? (n <= 30 ? 0.1 : 0.9) : rng());
    const r = riffle(freshDeck(), fixedCut);
    assert.equal(r.cut, 30);
    if (r.from[0] === 0) fromBig++;
  }
  assert.ok(Math.abs(fromBig / N - 30 / 52) < 0.02, `${fromBig / N}`);
});

test("on a deck of 4, one riffle gives each order with the GSR probability C(2 + 4 − r, 4) / 2^4", () => {
  // Bayer and Diaconis: after k riffles of n cards, an order with r rising sequences has probability
  // C(2^k + n − r, n) / 2^(kn). Here k = 1, n = 4: orders with 1 rising sequence 5/16, with 2 1/16, else 0.
  const rng = seeded(11);
  const seen = new Map<string, number>();
  const trials = 64_000;
  for (let i = 0; i < trials; i++) {
    const key = riffle([0, 1, 2, 3], rng).deck.join("");
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  assert.equal(seen.size, 12, "1 + 11 orders with two rising sequences");
  for (const [key, n] of seen) {
    const r = risingSequences([...key].map(Number));
    const want = r === 1 ? 5 / 16 : 1 / 16;
    assert.ok(Math.abs(n / trials - want) < 0.006, `${key}: ${(n / trials).toFixed(4)}, expected ${want}`);
  }
});

test("after k riffles there are never more than 2^k rising sequences", () => {
  const rng = seeded(42);
  for (let trial = 0; trial < 2000; trial++) {
    let deck = freshDeck();
    for (let k = 1; k <= 10; k++) {
      deck = riffle(deck, rng).deck;
      const r = risingSequences(deck);
      assert.ok(r <= 2 ** k, `${r} rising sequences after ${k} riffles`);
      assert.ok(r >= 1);
    }
  }
});

test("rising sequences head towards a random deck's 26.5 on average", () => {
  const rng = seeded(3);
  let total = 0;
  const trials = 500;
  for (let t = 0; t < trials; t++) {
    let deck = freshDeck();
    for (let k = 0; k < 12; k++) deck = riffle(deck, rng).deck;
    total += risingSequences(deck);
  }
  assert.ok(Math.abs(total / trials - 26.5) < 0.5, `${total / trials}`);
});

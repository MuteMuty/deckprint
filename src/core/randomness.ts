// How far a 52-card deck is from random after k riffles: the total variation distance between the
// deck's order and a perfectly random one, from 1 (as far as can be) to 0 (random).
//
// Bayer and Diaconis (1992) worked it out exactly. After k GSR riffles of n cards, an order with r
// rising sequences turns up with probability C(2^k + n − r, n) / 2^(kn), and A(n, r) orders (Eulerian
// numbers) have r rising sequences. Their Table 1 gives the result for n = 52 and k = 1…10; the page
// shows those numbers, and the same formula (checked against the table in tests/unit/randomness.test.ts)
// carries on past ten.

export const SOURCE_URL = "https://www.stat.berkeley.edu/~aldous/157/Papers/bayer_diaconis.pdf";
export const SOURCE_NAME = "Bayer & Diaconis, 1992";

/** Bayer & Diaconis (1992), "Trailing the dovetail shuffle to its lair", Table 1: n = 52, k = 1…10. */
export const BAYER_DIACONIS: readonly number[] = [1.0, 1.0, 1.0, 1.0, 0.924, 0.614, 0.334, 0.167, 0.085, 0.043];

const N = 52;
const past = new Map<number, number>();

/** The distance from random after k riffles: the published table up to ten, the formula after. */
export function distance(k: number): number {
  if (k <= 0) return 1;
  if (k <= BAYER_DIACONIS.length) return BAYER_DIACONIS[k - 1]!;
  let d = past.get(k);
  if (d === undefined) past.set(k, (d = exactDistance(k)));
  return d;
}

/** Eulerian numbers A(n, r) for r = 1…n: how many orders of n cards have r rising sequences. */
function eulerian(n: number): bigint[] {
  let row = [1n]; // n = 1
  for (let m = 2; m <= n; m++) {
    const next: bigint[] = [];
    for (let r = 1; r <= m; r++) {
      const same = r <= m - 1 ? row[r - 1]! * BigInt(r) : 0n;
      const fewer = r >= 2 ? row[r - 2]! * BigInt(m - r + 1) : 0n;
      next.push(same + fewer);
    }
    row = next;
  }
  return row;
}

function choose(n: bigint, k: number): bigint {
  if (n < BigInt(k)) return 0n;
  let c = 1n;
  for (let i = 1; i <= k; i++) c = (c * (n - BigInt(k) + BigInt(i))) / BigInt(i);
  return c;
}

/** The exact distance after k riffles of a 52-card deck, in whole numbers until the last division. */
export function exactDistance(k: number): number {
  if (k <= 0) return 1;
  const a = eulerian(N);
  let factorial = 1n;
  for (let i = 2n; i <= BigInt(N); i++) factorial *= i;
  const all = 2n ** BigInt(k * N);
  const twoK = 2n ** BigInt(k);
  // ½ Σ_r A(52, r) · |C(2^k + 52 − r, 52) / 2^(52k) − 1/52!|, over the common denominator 2^(52k) · 52!.
  let sum = 0n;
  for (let r = 1; r <= N; r++) {
    const diff = choose(twoK + BigInt(N - r), N) * factorial - all;
    sum += a[r - 1]! * (diff < 0n ? -diff : diff);
  }
  const den = 2n * all * factorial;
  // Nine significant digits are plenty.
  const scale = 10n ** 9n;
  return Number((sum * scale) / den) / 1e9;
}

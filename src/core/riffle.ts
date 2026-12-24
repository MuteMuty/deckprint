// The riffle: the Gilbert–Shannon–Reeds model of a person shuffling a deck (Gilbert 1955, Reeds 1981,
// as studied by Bayer and Diaconis 1992). Cut the deck in two with a Binomial(52, ½) split, then drop
// cards one at a time from either half, each time from a half with probability proportional to the
// cards it has left. Plain logic with the random source handed in, so it can be tested in Node.
//
// A deck is an array of cards, top first; a card is its starting position, 0 to 51, which is also what
// gives it its colour.

export const DECK_SIZE = 52;

/** Numbers in [0, 1). */
export type Rng = () => number;

export interface Riffle {
  /** The deck after the riffle, top first. */
  deck: number[];
  /** How many cards were in the top half. */
  cut: number;
  /** For each card of the result, the half it fell from: 0 for the top half, 1 for the bottom. */
  from: (0 | 1)[];
}

export const freshDeck = (n = DECK_SIZE): number[] => Array.from({ length: n }, (_, i) => i);

export function riffle(deck: readonly number[], rng: Rng): Riffle {
  // The cut: one fair coin per card.
  let cut = 0;
  for (let i = 0; i < deck.length; i++) if (rng() < 0.5) cut++;
  const top = deck.slice(0, cut);
  const bottom = deck.slice(cut);
  const out: number[] = [];
  const from: (0 | 1)[] = [];
  let a = 0;
  let b = 0;
  while (a < top.length || b < bottom.length) {
    const left = top.length - a;
    const right = bottom.length - b;
    if (rng() * (left + right) < left) {
      out.push(top[a++]!);
      from.push(0);
    } else {
      out.push(bottom[b++]!);
      from.push(1);
    }
  }
  return { deck: out, cut, from };
}

/**
 * Rising sequences: the runs of consecutive cards (0, 1, 2…) that still lie in their first order. A new
 * deck has one; each riffle can at most double them, and a random deck has about 26.5.
 */
export function risingSequences(deck: readonly number[]): number {
  if (!deck.length) return 0;
  const at = new Array<number>(deck.length);
  deck.forEach((card, i) => (at[card] = i));
  let runs = 1;
  for (let c = 1; c < deck.length; c++) if (at[c]! < at[c - 1]!) runs++;
  return runs;
}

/** A small seeded generator (mulberry32), for tests and the share image: the page itself uses `cryptoRng`. */
export function seeded(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The browser's own random numbers, drawn in batches. */
export function cryptoRng(): Rng {
  const buf = new Uint32Array(256);
  let i = buf.length;
  return () => {
    if (i === buf.length) {
      crypto.getRandomValues(buf);
      i = 0;
    }
    return buf[i++]! / 4294967296;
  };
}

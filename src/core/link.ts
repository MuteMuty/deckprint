// A deck in a link. The page writes the deck's exact order, and how many times it was riffled, in the
// address's fragment (after the #), which the browser never sends to a server: the deck stays in the
// visitor's browser and in the link they choose to send.
//
// The order is a Lehmer code: for each place in the deck, how many of the cards not yet placed are
// smaller than the card there. Read as one number in the factorial base, that's a different number below
// 52! for every order. 52! is just under 2^226, so the number fits in 38 characters of six bits each,
// from the URL-safe base64 alphabet, most significant first. The riffle count goes before it, then a dot:
// "7.Kd3…". Anything else reads as no deck, and the page quietly starts a new one.
import { DECK_SIZE, risingSequences } from "./riffle.ts";

export const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
/** Characters for the order: 6 × 38 = 228 bits, enough for every number below 52!. */
export const ORDER_LENGTH = 38;
/** The most riffles a link holds. Past it, the address keeps the last deck it could. */
export const MAX_RIFFLES = 9999;

export interface SharedDeck {
  deck: number[];
  riffles: number;
}

const n = DECK_SIZE;

/** The deck's order in 38 characters. Throws unless the deck is the 52 cards, each once. */
export function encodeOrder(deck: readonly number[]): string {
  if (deck.length !== n) throw new Error(`A deck has ${n} cards, not ${deck.length}.`);
  const used = new Array<boolean>(n).fill(false);
  let value = 0n;
  for (let i = 0; i < n; i++) {
    const card = deck[i]!;
    if (!Number.isInteger(card) || card < 0 || card >= n) throw new Error(`Not a card: ${card}.`);
    if (used[card]) throw new Error("A deck has each card once.");
    let smaller = 0;
    for (let c = 0; c < card; c++) if (!used[c]) smaller++;
    used[card] = true;
    // Horner's rule in the factorial base: the digit at place i is below n - i.
    value = value * BigInt(n - i) + BigInt(smaller);
  }
  let out = "";
  for (let i = 0; i < ORDER_LENGTH; i++) {
    out = ALPHABET[Number(value & 63n)] + out;
    value >>= 6n;
  }
  return out;
}

/** The deck a 38-character code stands for, or null for anything that isn't one. */
export function decodeOrder(code: string): number[] | null {
  if (code.length !== ORDER_LENGTH) return null;
  let value = 0n;
  for (const ch of code) {
    const d = ALPHABET.indexOf(ch);
    if (d < 0) return null;
    value = (value << 6n) | BigInt(d);
  }
  // The factorial-base digits, last place first. A number of 52! or more has some left over.
  const digits = new Array<number>(n);
  for (let i = n - 1; i >= 0; i--) {
    const base = BigInt(n - i);
    digits[i] = Number(value % base);
    value /= base;
  }
  if (value !== 0n) return null;
  const left = Array.from({ length: n }, (_, c) => c);
  return digits.map((d) => left.splice(d, 1)[0]!);
}

/** The fragment for a riffled deck, without the #: "7.Kd3…". */
export function toFragment(deck: readonly number[], riffles: number): string {
  if (!Number.isInteger(riffles) || riffles < 1 || riffles > MAX_RIFFLES) throw new Error(`A link holds 1 to ${MAX_RIFFLES} riffles, not ${riffles}.`);
  return `${riffles}.${encodeOrder(deck)}`;
}

const FRAGMENT = new RegExp(`^#?([1-9][0-9]{0,${String(MAX_RIFFLES).length - 1}})\\.([A-Za-z0-9_-]{${ORDER_LENGTH}})$`);

/**
 * The deck a fragment holds (with or without its #), or null. Null too for a deck its riffle count
 * couldn't have made: k riffles leave at most 2^k rising sequences, so more than that is a tampered link.
 */
export function fromFragment(fragment: string): SharedDeck | null {
  const m = FRAGMENT.exec(fragment);
  if (!m) return null;
  const riffles = Number(m[1]);
  if (riffles > MAX_RIFFLES) return null;
  const deck = decodeOrder(m[2]!);
  if (!deck) return null;
  if (risingSequences(deck) > 2 ** riffles) return null;
  return { deck, riffles };
}

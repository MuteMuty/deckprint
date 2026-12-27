// What the page says after each riffle: one plain line, and the distance from random as a number. Also
// what it says about a deck opened from a link, and the words that go with a shared deck.
import { distance } from "./randomness.ts";

/** Bayer and Diaconis: seven riffles make a 52-card deck random, near enough. */
export const RANDOM_AT = 7;

export const NEVER_BEFORE = "This order has almost certainly never existed before (52! ≈ 8×10⁶⁷).";

/** Under the distance, from seven riffles on, after the citation: the one place the page says seven is enough. */
export const SEVEN_NOTE = "By their measure, seven riffles makes a deck of 52 random.";

/**
 * Rising sequences a deck needs before the page will call its order new: more than four riffles can ever
 * make (2^4 = 16). A deck really riffled seven times has 16 or fewer about twice in 100,000 decks
 * (Bayer and Diaconis's formula, in randomness.ts), so an honest deck keeps its card.
 */
export const MIXED_RISING = 17;

/**
 * How many riffles the page goes by when it talks about a deck: the deck's own count, unless that count
 * claims seven or more for a deck whose order is still tidy (a link made by hand can carry any count).
 * Then the page judges the deck by its order: the fewest riffles that could have made its rising
 * sequences, which is under seven, so a fresh or nearly fresh deck never gets the never-existed card.
 */
export function judgedRiffles(riffles: number, rising: number): number {
  if (riffles < RANDOM_AT || rising >= MIXED_RISING) return riffles;
  return rising <= 1 ? 0 : Math.ceil(Math.log2(rising));
}

/** How mixed the deck is after some riffles, before seven. */
function say(riffles: number): string {
  if (riffles <= 0) return "Still in order.";
  return riffles <= 3 ? "Still very ordered." : riffles === 4 ? "Still ordered." : riffles === 5 ? "Starting to mix." : "Nearly random.";
}

const times = (k: number) => (k === 1 ? "once" : `${k} times`);

/** The line under the Riffle button, for the visitor's own deck. */
export function line(riffles: number, rising: number): string {
  if (riffles <= 0) return "A new deck, in order.";
  const k = judgedRiffles(riffles, rising);
  return `Riffles: ${riffles}. ${k >= RANDOM_AT ? NEVER_BEFORE : say(k)}`;
}

/** The line for a deck opened from someone's link, until it's riffled again. */
export function sharedLine(riffles: number, rising: number): string {
  const k = judgedRiffles(riffles, rising);
  const how = k >= RANDOM_AT ? "It has almost certainly never existed before." : say(k);
  return `Someone shuffled this deck ${times(riffles)}. ${how}`;
}

/** The heading on the share picture: the riffles the deck's order bears out, not only what a link claims. */
export function imageTitle(riffles: number, rising: number): string {
  const k = judgedRiffles(riffles, rising);
  return k <= 0 ? "Still in order" : `Riffled ${times(k)}`;
}

/** The share picture's file name, by the same count as its heading. */
export function pictureName(riffles: number, rising: number): string {
  const k = judgedRiffles(riffles, rising);
  return `deckprint-${k}-${k === 1 ? "riffle" : "riffles"}.png`;
}

/**
 * The words sent with the link. A tidy deck claiming seven riffles or more is worded by its judged count,
 * as the picture and its file name are; a count its order bears out is the sharer's own.
 */
export function shareText(riffles: number, rising: number): string {
  const k = judgedRiffles(riffles, rising);
  const how = k >= RANDOM_AT ? "It has almost certainly never existed before." : "Riffle it on from here.";
  if (k === riffles) return `I riffled this deck ${times(riffles)}. ${how}`;
  return `${k <= 0 ? "This deck is still in order." : `This deck looks riffled ${times(k)}.`} ${how}`;
}

/** The distance with three places, as the table prints it; a distance too small for three places says so. */
export function distanceText(riffles: number): string {
  const d = distance(riffles);
  return d < 0.0005 ? "< 0.001" : d.toFixed(3);
}

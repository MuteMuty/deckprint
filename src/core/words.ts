// What the page says after each riffle: one plain line, and the distance from random as a number. Also
// what it says about a deck opened from a link, and the words that go with a shared deck.
import { distance } from "./randomness.ts";

/** Bayer and Diaconis: seven riffles make a 52-card deck random, near enough. */
export const RANDOM_AT = 7;

export const NEVER_BEFORE = "This order has almost certainly never existed before (52! ≈ 8×10⁶⁷).";

/** Under the distance, from seven riffles on, after the citation: the one place the page says seven is enough. */
export const SEVEN_NOTE = "By their measure, seven riffles makes a deck of 52 random.";

/** How mixed the deck is after some riffles, before seven. */
function say(riffles: number): string {
  return riffles <= 3 ? "Still very ordered." : riffles === 4 ? "Still ordered." : riffles === 5 ? "Starting to mix." : "Nearly random.";
}

const times = (k: number) => (k === 1 ? "once" : `${k} times`);

export function line(riffles: number): string {
  if (riffles <= 0) return "A new deck, in order.";
  return `Riffles: ${riffles}. ${riffles >= RANDOM_AT ? NEVER_BEFORE : say(riffles)}`;
}

/** The line for a deck opened from someone's link, until it's riffled again. */
export function sharedLine(riffles: number): string {
  const how = riffles >= RANDOM_AT ? "It has almost certainly never existed before." : say(riffles);
  return `Someone shuffled this deck ${times(riffles)}. ${how}`;
}

/** The heading on the share picture. */
export const imageTitle = (riffles: number): string => `Riffled ${times(riffles)}`;

/** The words sent with the link. */
export function shareText(riffles: number): string {
  const how = riffles >= RANDOM_AT ? "It has almost certainly never existed before." : "Riffle it on from here.";
  return `I riffled this deck ${times(riffles)}. ${how}`;
}

/** The distance with three places, as the table prints it; a distance too small for three places says so. */
export function distanceText(riffles: number): string {
  const d = distance(riffles);
  return d < 0.0005 ? "< 0.001" : d.toFixed(3);
}

// What the page says after each riffle: one plain line, and the distance from random as a number.
import { distance } from "./randomness.ts";

/** Bayer and Diaconis: seven riffles make a 52-card deck random, near enough. */
export const RANDOM_AT = 7;

export const NEVER_BEFORE = "This order has almost certainly never existed before (52! ≈ 8×10⁶⁷).";

export function line(riffles: number): string {
  if (riffles <= 0) return "A new deck, in order.";
  const say = riffles <= 3 ? "Still very ordered." : riffles === 4 ? "Still ordered." : riffles === 5 ? "Starting to mix." : riffles === 6 ? "Nearly random." : NEVER_BEFORE;
  return `Riffles: ${riffles}. ${say}`;
}

/** The distance with three places, as the table prints it; a distance too small for three places says so. */
export function distanceText(riffles: number): string {
  const d = distance(riffles);
  return d < 0.0005 ? "< 0.001" : d.toFixed(3);
}

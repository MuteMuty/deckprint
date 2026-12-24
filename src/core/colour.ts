// The cards' colours: a rainbow by starting place, the top card red and the bottom one violet. These are
// the deck's own colours, the game board's, not the page's: the page itself uses the theme's tokens.
// OKLCH keeps every step the same lightness, so no stretch of the rainbow looks brighter than the rest.
import { DECK_SIZE } from "./riffle.ts";

const FIRST_HUE = 20;
const LAST_HUE = 320;

export const cardHue = (card: number, n = DECK_SIZE): number => FIRST_HUE + ((LAST_HUE - FIRST_HUE) * card) / (n - 1);

export const cardColour = (card: number, n = DECK_SIZE): string => `oklch(0.7 0.15 ${+cardHue(card, n).toFixed(3)})`;

// The riffle's timing and its sound. A riffle plays for RIFFLE_MS: the deck splits, holds, then the cards
// drop into the new fan one at a time, top card first (ui/deck.ts draws it from these numbers). The
// sound follows the same clock: one soft click per card as it lands, made in Web Audio (ui/sound.ts),
// never from a recording. Plain logic, so it can be tested in Node.

export const RIFFLE_MS = 1000;
/** How long a card takes to drop into its place, as a share of the riffle. */
export const DROP = 0.2;

/** When card i of n starts to drop, as a share of the riffle: from 0.32 for the top card to 0.77 for the last. */
export const dropStart = (i: number, n: number): number => 0.32 + (0.45 * i) / Math.max(1, n - 1);

/** When card i's click sounds, in ms from the riffle's start: as it lands, most of the way through its drop. */
export const clickAt = (i: number, n: number): number => Math.round((dropStart(i, n) + DROP * 0.7) * RIFFLE_MS);

export interface SoundState {
  /** The visitor has pressed, tapped or typed on the page: browsers play nothing before that. */
  unlocked: boolean;
  muted: boolean;
  /** prefers-reduced-motion: the cards just move, and the sound is one short brush. */
  reduced: boolean;
}

export type Sound = { kind: "click" | "brush"; at: number };

/** What one riffle of n cards plays, in ms from its start. */
export function riffleSounds(s: SoundState, n: number): Sound[] {
  if (!s.unlocked || s.muted) return [];
  if (s.reduced) return [{ kind: "brush", at: 0 }];
  return Array.from({ length: n }, (_, i) => ({ kind: "click" as const, at: clickAt(i, n) }));
}

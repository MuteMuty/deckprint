// The fanned deck on the page: 52 cards drawn in CSS (style.css, .card), each placed by a transform.
// Every pose is a turn about a pivot below the card (transform-origin in style.css) plus a shift in
// card widths, so the fan scales with the cards and needs no measuring.
//
// A riffle plays in three steps, as one Web Animation per card: the deck splits into its two halves,
// left and right; the halves hold for a moment; then the cards drop into the new fan one at a time,
// top card first. Under reduced motion the cards simply move to their new places.
import { cardColour } from "../core/colour.ts";
import type { Riffle } from "../core/riffle.ts";
import { DROP, RIFFLE_MS, dropStart } from "../core/sound.ts";

interface Pose {
  /** Shift across, in card widths. */
  x: number;
  /** Shift up or down, in card heights. */
  y: number;
  /** Turn about the pivot, in degrees. */
  a: number;
}

/** The fan's whole spread, in degrees. */
const FAN = 110;
const RESET_MS = 450;

const fanPose = (i: number, n: number): Pose => ({ x: 0, y: 0, a: n > 1 ? -FAN / 2 + (FAN * i) / (n - 1) : 0 });

/** A card in one of the two halves: the top half to the left, the bottom half to the right, each a tighter fan. */
function splitPose(i: number, size: number, half: 0 | 1): Pose {
  const spread = Math.min(44, 1.8 * (size - 1));
  const a = size > 1 ? -spread / 2 + (spread * i) / (size - 1) : 0;
  return { x: half === 0 ? -1.3 : 1.3, y: -0.05, a };
}

const transform = (p: Pose) => `translate(${(p.x * 100).toFixed(2)}%, ${(p.y * 100).toFixed(2)}%) rotate(${p.a.toFixed(2)}deg)`;

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export class DeckView {
  private readonly cards: HTMLElement[];
  private running: Animation[] = [];

  /** The cards, kept by card (its first place), laid out in the deck's order: a new deck or one from a link. */
  constructor(el: HTMLElement, deck: readonly number[]) {
    this.cards = deck.map((_, card) => {
      const c = document.createElement("span");
      c.className = "card";
      c.style.setProperty("--card", cardColour(card, deck.length));
      return c;
    });
    el.replaceChildren(...this.cards);
    this.place(deck);
  }

  /** Whether a riffle or reset is still moving. */
  get animating(): boolean {
    return this.running.some((a) => a.playState === "running");
  }

  /** Every card straight to its place in the fan, with no motion: a deck that arrives from a link. */
  place(deck: readonly number[]): void {
    this.stop();
    deck.forEach((card, i) => this.set(card, i, fanPose(i, deck.length)));
  }

  private set(card: number, i: number, pose: Pose): void {
    const c = this.cards[card]!;
    c.style.transform = transform(pose);
    c.style.zIndex = String(i + 1);
  }

  /** A riffle still on its way jumps to its end: each card's style already holds where it ends up. */
  private stop(): void {
    for (const a of this.running) a.cancel();
    this.running = [];
  }

  /** The riffle, from the deck as it was to the deck as it is now. */
  riffle(before: readonly number[], r: Riffle, reduced = reducedMotion()): void {
    this.stop();
    const n = r.deck.length;
    if (reduced) return this.place(r.deck);
    // Where each card sits in its half.
    const inHalf = new Map<number, number>();
    before.forEach((card, i) => inHalf.set(card, i < r.cut ? i : i - r.cut));
    const sizes = [r.cut, n - r.cut] as const;
    const was = new Map<number, Pose>(before.map((card, i) => [card, fanPose(i, n)]));
    r.deck.forEach((card, i) => {
      const half = r.from[i]!;
      const from = was.get(card)!;
      const split = splitPose(inHalf.get(card)!, sizes[half], half);
      const to = fanPose(i, n);
      this.set(card, i, to);
      // The same clock as the riffle's sound (core/sound.ts): each card clicks as it lands.
      const drop = dropStart(i, n);
      const anim = this.cards[card]!.animate(
        [
          { transform: transform(from), offset: 0, easing: "cubic-bezier(0.3, 0, 0.2, 1)" },
          { transform: transform(split), offset: 0.26 },
          { transform: transform(split), offset: drop, easing: "cubic-bezier(0.4, 0, 0.2, 1)" },
          { transform: transform(to), offset: drop + DROP },
          { transform: transform(to), offset: 1 },
        ],
        { duration: RIFFLE_MS },
      );
      this.running.push(anim);
    });
  }

  /** Back to a new deck: the cards slide straight to their first places. */
  reset(before: readonly number[], deck: readonly number[]): void {
    this.stop();
    if (reducedMotion()) return this.place(deck);
    const n = deck.length;
    const was = new Map<number, Pose>(before.map((card, i) => [card, fanPose(i, n)]));
    deck.forEach((card, i) => {
      const to = fanPose(i, n);
      this.set(card, i, to);
      this.running.push(this.cards[card]!.animate([{ transform: transform(was.get(card)!) }, { transform: transform(to) }], { duration: RESET_MS, easing: "cubic-bezier(0.3, 0, 0.2, 1)" }));
    });
  }

  /** For the playtest: whether the cards are where the deck says. */
  order(): number[] {
    return this.cards.map((c, card) => [Number(c.style.zIndex) - 1, card] as const).sort((a, b) => a[0] - b[0]).map(([, card]) => card);
  }
}

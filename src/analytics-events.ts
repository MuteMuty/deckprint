// Deckprint's usage events: the only ones it may send (lab SAFETY.md, "Usage events", lab#71), following
// the lab-wide convention: `$pageview`, then `play_started` on the first riffle and `play_finished` when
// the deck reaches seven riffles (random, by Bayer and Diaconis), each at most once per page load.
// Nothing about the deck is ever sent: no order, no counts, no colours.
// Adding an event or value here is a normal commit; anything new in kind needs Erik.
import type { AllowList } from "./analytics.ts";
import { RANDOM_AT } from "./core/words.ts";

export const PROJECT = "deckprint";

export const EVENTS = {
  $pageview: {},
  play_started: {},
  play_finished: {},
} satisfies AllowList;

/** Which play events a riffle sends: each once per page load, however many times the deck is reset. */
export class PlayEvents {
  private started = false;
  private finished = false;
  private readonly send: (name: keyof typeof EVENTS) => void;

  constructor(send: (name: keyof typeof EVENTS) => void) {
    this.send = send;
  }

  /** Called after each riffle with the deck's riffle count. */
  riffled(riffles: number): void {
    if (!this.started && riffles >= 1) {
      this.started = true;
      this.send("play_started");
    }
    if (!this.finished && riffles >= RANDOM_AT) {
      this.finished = true;
      this.send("play_finished");
    }
  }
}

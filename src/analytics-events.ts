// Deckprint's usage events: the only ones it may send (lab SAFETY.md, "Usage events", lab#71), following
// the lab-wide convention: `$pageview`, then `play_started` on the first riffle and `play_finished` when
// the deck reaches seven riffles (random, by Bayer and Diaconis), each at most once per page load. Seven
// goes by the deck's own order (judgedRiffles in core/words.ts), not the count a link carries.
// `deck_shared {method}` says how a deck was passed on: the share sheet, a copied link or a downloaded
// picture. Nothing about the deck is ever sent: no order, no counts, no colours, no link.
// Adding an event or value here is a normal commit; anything new in kind needs Erik.
import type { AllowList } from "./analytics.ts";
import { RANDOM_AT, judgedRiffles } from "./core/words.ts";

export const PROJECT = "deckprint";

export const EVENTS = {
  $pageview: {},
  play_started: {},
  play_finished: {},
  deck_shared: { method: ["share", "copy", "download"] },
} satisfies AllowList;

/** Which play events a riffle sends: each once per page load, however many times the deck is reset. */
export class PlayEvents {
  private started = false;
  private finished = false;
  private readonly send: (name: "play_started" | "play_finished") => void;

  constructor(send: (name: "play_started" | "play_finished") => void) {
    this.send = send;
  }

  /** Called after each riffle with the deck's riffle count and its rising sequences. */
  riffled(riffles: number, rising: number): void {
    if (!this.started && riffles >= 1) {
      this.started = true;
      this.send("play_started");
    }
    if (!this.finished && judgedRiffles(riffles, rising) >= RANDOM_AT) {
      this.finished = true;
      this.send("play_finished");
    }
  }
}

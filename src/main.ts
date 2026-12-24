// The design system's page stylesheet and the Lab theme, from the vendored copy, then Deckprint's own
// styles. Nothing under _bl/ is edited by hand: it's synced from the design repo.
import "./_bl/bl.css";
import "./_bl/theme.css";
import "./style.css";
import { cryptoRng, freshDeck, riffle, risingSequences } from "./core/riffle.ts";
import { distance } from "./core/randomness.ts";
import { RANDOM_AT, distanceText, line } from "./core/words.ts";
import { cardColour } from "./core/colour.ts";
import { Gesture } from "./core/gesture.ts";
import { DeckView } from "./ui/deck.ts";
import { Likes, likeLabel, shortCount } from "./core/likes.ts";
import { loadAnalytics, track } from "./analytics.ts";
import { EVENTS, PROJECT, PlayEvents } from "./analytics-events.ts";

const $ = <T extends HTMLElement>(sel: string): T => document.querySelector<T>(sel)!;

const rng = cryptoRng();
let deck = freshDeck();
let riffles = 0;

const table = $("#table");
const view = new DeckView(table, deck);
const riffleBtn = $<HTMLButtonElement>("#riffle");
const strip = $("#strip");
const stripCells = deck.map((card) => {
  const s = document.createElement("span");
  s.style.setProperty("--card", cardColour(card));
  return s;
});
const events = new PlayEvents((name) => {
  try { track(name); } catch {}
});

// --- what the page says about the deck ----------------------------------------------------

function show(): void {
  const rising = risingSequences(deck);
  const d = distance(riffles);
  $("#line").textContent = line(riffles);
  $("#riffles").textContent = String(riffles);
  $("#rising").textContent = String(rising);
  $("#distance").textContent = distanceText(riffles);
  // The bar runs from ordered (distance 1) to random (distance 0).
  const meter = $("#meter");
  const toward = 1 - d;
  meter.setAttribute("aria-valuenow", toward.toFixed(3));
  meter.setAttribute("aria-valuetext", `Distance from random ${distanceText(riffles)}`);
  $("#meter-fill").style.setProperty("--toward", toward.toFixed(4));
  strip.replaceChildren(...deck.map((card) => stripCells[card]!));
  strip.setAttribute("aria-label", riffles === 0 ? "The deck's colours in order: a smooth rainbow." : `The deck's colours in order, broken into ${rising} ${rising === 1 ? "run" : "runs"}.`);
  $("#seven").hidden = riffles < RANDOM_AT;
  document.body.dataset.riffles = String(Math.min(riffles, RANDOM_AT));
}

// --- riffling -----------------------------------------------------------------------------

function doRiffle(): void {
  const before = deck;
  const r = riffle(before, rng);
  deck = r.deck;
  riffles++;
  riffleBtn.classList.remove("bl-toy-button--invited");
  view.riffle(before, r);
  show();
  events.riffled(riffles);
}

function reset(): void {
  const before = deck;
  deck = freshDeck();
  riffles = 0;
  view.reset(before, deck);
  show();
}

riffleBtn.addEventListener("click", doRiffle);
$("#reset").addEventListener("click", reset);

// A tap, click or swipe on the deck. The table takes every touch itself (touch-action: none in
// style.css), so a swipe across it riffles and never scrolls the page.
const gesture = new Gesture(doRiffle);
table.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  table.setPointerCapture?.(e.pointerId);
  gesture.down(e.pointerId, e.clientX, e.clientY);
});
table.addEventListener("pointermove", (e) => gesture.move(e.pointerId, e.clientX, e.clientY));
table.addEventListener("pointerup", (e) => gesture.up(e.pointerId));
table.addEventListener("pointercancel", (e) => gesture.cancel(e.pointerId));

// Space riffles from anywhere on the page, unless it would press or type into something else.
document.addEventListener("keydown", (e) => {
  if (e.key !== " " || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target as HTMLElement | null;
  if (t?.closest("button, a, input, textarea, select, summary, [contenteditable]")) return;
  e.preventDefault();
  doRiffle();
});

// --- likes ---------------------------------------------------------------------------
// A heart with the live count from the lab hub (see core/likes.ts). It stays hidden until the counts
// load and shows nothing if they never do. The deck never waits for it.

const likeBtn = $<HTMLButtonElement>("#like");
const likeNote = $("#like-note");
let likeStore: Storage | null = null;
try {
  likeStore = window.localStorage;
} catch {
  // Storage blocked: a like still works within this page.
}
const likes = new Likes({
  fetch: (input, init) => fetch(input, init),
  storage: likeStore,
  onChange(s) {
    likeBtn.hidden = !s.ready;
    likeBtn.setAttribute("aria-pressed", String(s.liked));
    likeBtn.setAttribute("aria-label", likeLabel(s.count));
    if (s.busy) likeBtn.setAttribute("aria-busy", "true");
    else likeBtn.removeAttribute("aria-busy");
    $("#like-n").textContent = shortCount(s.count);
  },
  onNote(text) {
    likeNote.textContent = text;
  },
});
likeBtn.addEventListener("click", () => {
  likeNote.textContent = "";
  if (!likes.state.liked && !likes.state.busy) {
    likeBtn.classList.remove("pop");
    void likeBtn.offsetWidth; // restart the animation
    likeBtn.classList.add("pop");
  }
  void likes.toggle();
});

// --- start up ------------------------------------------------------------------------

show();
void likes.load();
loadAnalytics(PROJECT, EVENTS);

// A read-only view for the playtest.
Object.defineProperty(window, "__deckprint", {
  value: Object.freeze({
    riffles: () => riffles,
    deck: () => [...deck],
    drawn: () => view.order(),
    rising: () => risingSequences(deck),
    animating: () => view.animating,
  }),
});

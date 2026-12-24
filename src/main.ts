// The design system's page stylesheet and the Lab theme, from the vendored copy, then Deckprint's own
// styles. Nothing under _bl/ is edited by hand: it's synced from the design repo.
import "./_bl/bl.css";
import "./_bl/theme.css";
import "./style.css";
import { cryptoRng, freshDeck, riffle, risingSequences } from "./core/riffle.ts";
import { distance } from "./core/randomness.ts";
import { RANDOM_AT, distanceText, line, shareText, sharedLine } from "./core/words.ts";
import { cardColour } from "./core/colour.ts";
import { Gesture } from "./core/gesture.ts";
import { DeckView } from "./ui/deck.ts";
import { Likes, likeLabel, shortCount } from "./core/likes.ts";
import { MAX_RIFFLES, fromFragment, toFragment } from "./core/link.ts";
import { copyMessage, shareDeck } from "./core/share.ts";
import { loadPictureFont, pictureFile } from "./ui/picture.ts";
import { loadAnalytics, track } from "./analytics.ts";
import { EVENTS, PROJECT, PlayEvents } from "./analytics-events.ts";

const $ = <T extends HTMLElement>(sel: string): T => document.querySelector<T>(sel)!;

const rng = cryptoRng();
let deck = freshDeck();
let riffles = 0;
/** The deck came from someone's link and hasn't been riffled here yet: the "check my deck" view. */
let fromLink = false;

// A deck in the address (core/link.ts): opened from a link, or this page reloaded. The tab's own history
// entry remembers a deck riffled here (OWN), so a reload keeps it as the visitor's own, not someone else's.
// A fragment that isn't a deck is dropped quietly, and the page starts a new deck.
const OWN = { deckprint: "own" };
const opened = fromFragment(location.hash);
if (opened) {
  ({ deck, riffles } = opened);
  fromLink = (history.state as typeof OWN | null)?.deckprint !== OWN.deckprint;
} else if (location.hash) clearAddress();

const table = $("#table");
const view = new DeckView(table, freshDeck());
view.place(deck);
const riffleBtn = $<HTMLButtonElement>("#riffle");
const strip = $("#strip");
const stripCells = freshDeck().map((card) => {
  const s = document.createElement("span");
  s.style.setProperty("--card", cardColour(card));
  return s;
});
const events = new PlayEvents((name) => {
  try { track(name); } catch {}
});
const shared = (method: "share" | "copy" | "download") => {
  try { track("deck_shared", { method }); } catch {}
};

// --- what the page says about the deck ----------------------------------------------------

function show(): void {
  const rising = risingSequences(deck);
  const d = distance(riffles);
  $("#line").textContent = fromLink ? sharedLine(riffles) : line(riffles);
  $("#own-row").hidden = !fromLink;
  document.body.toggleAttribute("data-from-link", fromLink);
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
  $("#share").hidden = riffles < 1;
  $("#share-about").hidden = riffles < 1;
  forgetPicture();
}

// --- the deck in the address -------------------------------------------------------------
// The fragment (after the #) never reaches a server. Each riffle replaces the address rather than adding
// to the history, so Back leaves the page instead of stepping through riffles.

function clearAddress(): void {
  history.replaceState(null, "", location.pathname + location.search);
}

function writeAddress(): void {
  if (riffles < 1) clearAddress();
  else if (riffles <= MAX_RIFFLES) history.replaceState(OWN, "", `#${toFragment(deck, riffles)}`);
}

// Another deck's link pasted into this tab changes only the fragment, so the page doesn't reload: show it.
addEventListener("hashchange", () => {
  const next = fromFragment(location.hash);
  if (!next || (next.riffles === riffles && next.deck.every((c, i) => c === deck[i]))) return;
  ({ deck, riffles } = next);
  fromLink = true;
  view.place(deck);
  show();
});

// --- riffling -----------------------------------------------------------------------------

function doRiffle(): void {
  const before = deck;
  const r = riffle(before, rng);
  deck = r.deck;
  riffles++;
  // A deck from a link riffles on from where it was: from here on it's this visitor's deck.
  fromLink = false;
  riffleBtn.classList.remove("bl-toy-button--invited");
  view.riffle(before, r);
  show();
  writeAddress();
  events.riffled(riffles);
}

function reset(): void {
  const before = deck;
  deck = freshDeck();
  riffles = 0;
  fromLink = false;
  view.reset(before, deck);
  show();
  writeAddress();
}

riffleBtn.addEventListener("click", doRiffle);
$("#reset").addEventListener("click", reset);
$("#own").addEventListener("click", () => {
  reset();
  riffleBtn.focus();
});

// --- sharing -------------------------------------------------------------------------------
// The share sheet gets the link and the strip's picture; without one, the link is copied and the picture
// offered as a download. The picture is drawn on this device (ui/picture.ts) and goes only where it's sent.

const shareNote = $("#share-note");
const downloadRow = $("#download-row");
const download = $<HTMLAnchorElement>("#download");
let pictureUrl = "";

/** The deck has changed: what was said about sharing the last one, and its picture, no longer apply. */
function forgetPicture(): void {
  shareNote.textContent = "";
  shareNote.classList.remove("bl-message--ok", "bl-message--error");
  downloadRow.hidden = true;
  download.removeAttribute("href");
  if (pictureUrl) URL.revokeObjectURL(pictureUrl);
  pictureUrl = "";
}

$("#share").addEventListener("click", async () => {
  if (riffles < 1) return;
  forgetPicture();
  // Everything up to the share sheet happens at once, so it still counts as the visitor's tap.
  const file = pictureFile(deck, riffles);
  const url = `${location.origin}${location.pathname}#${toFragment(deck, Math.min(riffles, MAX_RIFFLES))}`;
  const outcome = await shareDeck(
    {
      share: typeof navigator.share === "function" ? (data) => navigator.share(data) : undefined,
      canShare: typeof navigator.canShare === "function" ? (data) => navigator.canShare(data) : undefined,
      copy: navigator.clipboard ? (text) => navigator.clipboard.writeText(text) : undefined,
    },
    { url, title: "Deckprint", text: shareText(riffles), file },
  );
  if (outcome.method === "cancelled") return;
  shared(outcome.method);
  if (outcome.method === "share") return;
  shareNote.textContent = copyMessage(outcome.copied);
  shareNote.classList.add(outcome.copied ? "bl-message--ok" : "bl-message--error");
  pictureUrl = URL.createObjectURL(file);
  download.href = pictureUrl;
  download.download = file.name;
  downloadRow.hidden = false;
});
download.addEventListener("click", () => shared("download"));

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
loadPictureFont();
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
    fromLink: () => fromLink,
  }),
});

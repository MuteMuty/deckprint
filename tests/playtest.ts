// Deckprint playtest: riffles the deck in a real browser at phone (390x844, by swipe and tap) and laptop
// (1280x800, by click, drag and Space) sizes, each in light and dark, with screenshots.
//
// Each run checks that the very first swipe, click or Space riffles at once, with nothing to read first;
// that a swipe on the deck never scrolls the page (and, as a control, that the same swipe elsewhere does);
// that every riffle keeps the rising sequences within 2^k, the strip and the drawn fan in the deck's
// order, and the page's line, figures and bar in step; that seven riffles say the order has almost
// certainly never existed before, with Bayer and Diaconis linked; that New deck puts it back; and that
// nothing is written to cookies, localStorage or sessionStorage by playing. A reduced-motion run checks
// the cards move with no animation. The like heart uses a mocked API (never the live one): it shows the
// mocked count, likes once, and stays hidden when the API is down or slow, while the deck still riffles.
//
// The deck in the link: each riffle writes the deck into the address's fragment without adding history;
// a deck link opens that exact deck (order, riffle count, rising sequences) in its "check my deck" view at
// phone and laptop sizes, survives a reload, riffles on from where it was and gives way to a new deck;
// broken or tampered fragments open a new deck quietly. Share: with a stand-in Web Share API it hands over
// the link and a PNG, and without one it copies the link, says so and offers the PNG to download. Both
// PNGs are saved and their strips read back band by band against the deck.
//
// Slice 3: Share tapped twice with a share sheet that stays open opens it once and never copies; a link
// claiming seven or more riffles for a tidy deck gets no never-existed card; a bad fragment typed into the
// open tab gives a new deck and leaves the address clean. The riffle's sound is watched through Web Audio:
// nothing before the first gesture, 52 clicks on the cards' clock, one short sound under reduced motion,
// and Mute (aria-pressed, for this page load only). A 320 px phone run checks nothing spills sideways.
// lab#171: the 404 page's body fills the window at phone and desktop sizes, in light and dark.
// lab#191: shared on, a factory-order deck from a link claiming 9 or 9999 riffles is worded as still in order.
//
// Every request is watched: nothing may go anywhere but Deckprint's own origin and the lab hub's like
// API. A separate run under a made-up *.brightloopapps.com address checks the usage events with the
// hub's built shared script and a stand-in PostHog: $pageview, play_started and play_finished, once each.
//
// Usage: node tests/playtest.ts <baseUrl>
// Env:   PLAYTEST_BROWSER  Chromium-based browser executable (default: Brave; falls back to Playwright's Chromium)
//        PLAYTEST_OUT      screenshot folder (default: ./playtest-out)
//        LAB_ANALYTICS_JS  the hub's built shared analytics script (default: ~/brightloop-lab/lab/hub/public/analytics/v1.js)
// Exit:  0 = pass, 1 = fail (reasons printed)
import { chromium } from "playwright";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { homedir } from "node:os";
import { gunzipSync } from "node:zlib";
import assert from "node:assert/strict";
import { encodeOrder, fromFragment, toFragment } from "../src/core/link.ts";
import { freshDeck, riffle, risingSequences, seeded } from "../src/core/riffle.ts";
import { judgedRiffles, line as ownLine, sharedLine } from "../src/core/words.ts";
import { clickAt } from "../src/core/sound.ts";
import { PICTURE, bandEdges } from "../src/core/picture.ts";

const base = process.argv[2];
if (!base) {
  console.error("usage: node tests/playtest.ts <baseUrl>");
  process.exit(2);
}
const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = process.env.PLAYTEST_OUT || join(repo, "playtest-out");
const browserPath = process.env.PLAYTEST_BROWSER || "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser";
const LAB = "https://lab.brightloopapps.com";
const SOURCE = "https://www.stat.berkeley.edu/~aldous/157/Papers/bayer_diaconis.pdf";
const own = new URL(base).origin;
mkdirSync(out, { recursive: true });

declare global { interface Window { __deckprint?: any; labAnalytics?: any; __audio?: any } }

const failures: string[] = [];
const fail = (msg: string) => failures.push(msg);
async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (e) {
    fail(`${name}: ${String(e.message).split("\n")[0]}`);
  }
}

const launch = (extra: string[] = []) => {
  const exe = existsSync(browserPath) ? { executablePath: browserPath } : {};
  return chromium.launch({ ...exe, args: extra }).catch(() => chromium.launch({ args: extra }));
};

// --- the mocked like API ------------------------------------------------------------------------
type LikeMode = "ok" | "down" | "slow";
async function mockLikes(context, mode: LikeMode = "ok") {
  const api = { total: 12, calls: [] as string[] };
  await context.route(`${LAB}/api/likes**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { "access-control-allow-origin": own, vary: "Origin", "cache-control": "no-store" };
    const send = (status: number, body?: unknown) =>
      route.fulfill({ status, headers: cors, contentType: "application/json", body: body === undefined ? undefined : JSON.stringify(body) }).catch(() => {});
    api.calls.push(`${req.method()} ${url.pathname}${url.search}`);
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { ...cors, "access-control-allow-methods": "POST, DELETE", "access-control-allow-headers": "content-type" } }).catch(() => {});
    if (mode === "down") return route.abort("failed").catch(() => {});
    if (mode === "slow") return void setTimeout(() => send(200, { deckprint: { total: api.total, week: 1 } }), 8000);
    if (req.method() === "GET" && url.pathname === "/api/likes") return send(200, { deckprint: { total: api.total, week: 2 }, clapscale: { total: 40, week: 9 } });
    if (url.pathname !== "/api/likes/deckprint") return send(404, { error: "Unknown project." });
    if (req.method() === "POST") {
      const receipt = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
      api.total++;
      return send(200, { receipt, total: api.total, week: 3 });
    }
    return send(405, { error: "Use POST or DELETE." });
  });
  return api;
}

// --- pages ----------------------------------------------------------------------------------------
type Seen = { url: string; method: string; body: number; after: boolean };
type Opts = { width: number; height: number; scheme: "light" | "dark"; phone: boolean; likes?: LikeMode; reduced?: boolean; path?: string; webShare?: boolean; shareDelay?: number };

async function openPage(browser, name: string, opts: Opts) {
  const context = await browser.newContext({
    viewport: { width: opts.width, height: opts.height },
    colorScheme: opts.scheme,
    reducedMotion: opts.reduced ? "reduce" : "no-preference",
    hasTouch: opts.phone,
    isMobile: opts.phone,
    deviceScaleFactor: opts.phone ? 2 : 1,
  });
  const likes = await mockLikes(context, opts.likes ?? "ok");
  await standInShare(context, opts.webShare ?? false, opts.shareDelay ?? 0);
  await listenToAudio(context);
  const page = await context.newPage();
  const seen: Seen[] = [];
  let loaded = false;
  page.on("request", (r) => seen.push({ url: r.url(), method: r.method(), body: r.postDataBuffer()?.length ?? 0, after: loaded }));
  page.on("websocket", (ws) => fail(`${name}: the page opened a WebSocket to ${ws.url()}`));
  const downLine = (t: string) => opts.likes === "down" && /Failed to load resource: net::ERR_FAILED/.test(t);
  page.on("console", (m) => m.type() === "error" && !downLine(m.text()) && fail(`${name}: console error: ${m.text()}`));
  page.on("pageerror", (e) => fail(`${name}: page error: ${e.message}`));
  await page.goto(new URL(opts.path ?? "/", base).href, { waitUntil: "load" });
  loaded = true;
  return { page, context, seen, likes };
}

/**
 * The share sheet and the clipboard, as the page sees them: a stand-in Web Share API that keeps what it
 * was handed (the picture as bytes), or none at all, and a stand-in clipboard in the page. Never the
 * system's real share sheet or clipboard, which may be the person's own on this Mac.
 */
async function standInShare(context, webShare: boolean, delay: number) {
  await context.addInitScript(([webShare, delay]) => {
    const w = window as any;
    w.__clipboard = "";
    const clipboard = { writeText: async (t: string) => void (w.__clipboard = String(t)), readText: async () => w.__clipboard };
    Object.defineProperty(Navigator.prototype, "clipboard", { get: () => clipboard, configurable: true });
    if (!webShare) {
      Object.defineProperty(Navigator.prototype, "share", { value: undefined, configurable: true });
      Object.defineProperty(Navigator.prototype, "canShare", { value: undefined, configurable: true });
      return;
    }
    w.__shared = [];
    w.__shareCalls = 0;
    // Like a real share sheet, it stays open for a while (delay ms) and refuses a second call meanwhile.
    let open = false;
    Object.defineProperty(Navigator.prototype, "canShare", { value: (data) => !data.files || data.files.every((f) => f instanceof File && f.type === "image/png"), configurable: true });
    Object.defineProperty(Navigator.prototype, "share", {
      configurable: true,
      value: async (data) => {
        w.__shareCalls++;
        if (open) throw new DOMException("A share is already in progress.", "InvalidStateError");
        open = true;
        if (delay) await new Promise((r) => setTimeout(r, delay));
        open = false;
        const files = [];
        for (const f of data.files ?? []) files.push({ name: f.name, type: f.type, isFile: f instanceof File, bytes: Array.from(new Uint8Array(await f.arrayBuffer())) });
        w.__shared.push({ url: data.url, title: data.title, text: data.text, files });
      },
    });
  }, [webShare, delay] as const);
}

/**
 * The page's Web Audio, watched: how many audio contexts it made, and when each sound was set to start
 * (seconds after the context's clock at the time). Sound still plays as usual.
 */
async function listenToAudio(context) {
  await context.addInitScript(() => {
    const w = window as any;
    w.__audio = { created: 0, starts: [] as number[] };
    const Orig = window.AudioContext;
    if (!Orig) return;
    (window as any).AudioContext = class extends Orig {
      constructor(...args: any[]) {
        super(...args);
        w.__audio.created++;
      }
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0, ...rest: any[]) {
      w.__audio.starts.push(when - this.context.currentTime);
      return start.call(this, when, ...rest);
    };
  });
}
const audio = (page) => page.evaluate(() => ({ created: window.__audio.created as number, starts: [...window.__audio.starts] as number[] }));

/** Nothing but Deckprint's own files and the like API, and after load nothing with a body except a like. */
function checkNetwork(name: string, seen: Seen[]) {
  for (const r of seen) {
    if (r.url.startsWith("data:") || r.url.startsWith("blob:")) continue;
    const like = r.url.startsWith(`${LAB}/api/likes`);
    if (new URL(r.url).origin !== own && !like) fail(`${name}: request to somewhere other than Deckprint and the like API: ${r.url}`);
    if (r.after && r.body > 0 && !(like && r.body < 200)) fail(`${name}: a request after load carried ${r.body} bytes: ${r.method} ${r.url}`);
    if (r.after && r.method !== "GET" && !like) fail(`${name}: ${r.method} ${r.url} after load`);
  }
}

const state = (page) => page.evaluate(() => ({
  riffles: window.__deckprint.riffles(),
  deck: window.__deckprint.deck(),
  drawn: window.__deckprint.drawn(),
  rising: window.__deckprint.rising(),
  animating: window.__deckprint.animating(),
  fromLink: window.__deckprint.fromLink(),
}));
const shot = (page, file: string) => page.screenshot({ path: join(out, file) });
const shotFull = (page, file: string) => page.screenshot({ path: join(out, file), fullPage: true });
/** Waits for a riffle's cards to land, so a picture shows the fan. */
const settle = (page) => page.waitForFunction(() => !window.__deckprint.animating(), null, { timeout: 5000 });

/**
 * Where the page has scrolled to once it has stopped: the design system scrolls smoothly, so a scroll that
 * focus or a key starts lands a few hundred ms later. Still means the same scrollY for 12 frames in a row.
 */
const scrollStill = (page): Promise<number> =>
  page.evaluate(
    () =>
      new Promise<number>((done, failed) => {
        const give = setTimeout(() => failed(new Error("the page never stopped scrolling")), 5000);
        let last = scrollY;
        let still = 0;
        const tick = () => {
          if (scrollY === last) still++;
          else [last, still] = [scrollY, 0];
          if (still < 12) return void requestAnimationFrame(tick);
          clearTimeout(give);
          done(scrollY);
        };
        requestAnimationFrame(tick);
      }),
  );

/** A finger dragged across a point, by the browser's own touch events (Playwright's touchscreen only taps). */
async function swipe(page, cdp, from: { x: number; y: number }, by: { x: number; y: number }) {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from.x, y: from.y }] });
  for (let i = 1; i <= 8; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from.x + (by.x * i) / 8, y: from.y + (by.y * i) / 8 }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(150);
}

const centre = async (page, sel: string) => {
  const b = await page.locator(sel).boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

/** After a riffle: the line, the figures, the bar and the strip all say what the deck is. */
async function checkShown(page, k: number, fromLink = false) {
  const s = await state(page);
  assert.equal(s.fromLink, fromLink, "the check-my-deck view");
  assert.equal(s.riffles, k, "riffle count");
  assert.ok(s.rising >= 1 && s.rising <= 2 ** k, `${s.rising} rising sequences after ${k} riffles`);
  assert.deepEqual([...s.deck].sort((a, b) => a - b), Array.from({ length: 52 }, (_, i) => i), "the deck isn't the 52 cards");
  assert.deepEqual(s.drawn, s.deck, "the fan isn't drawn in the deck's order");
  assert.equal(await page.locator("#riffles").textContent(), String(k));
  assert.equal(await page.locator("#rising").textContent(), String(s.rising));
  const line = await page.locator("#line").textContent();
  const table = [1, 1, 1, 1, 0.924, 0.614, 0.334, 0.167, 0.085, 0.043];
  // What the page says goes by the deck's own order: the count, unless it claims seven for a tidy deck.
  const j = judgedRiffles(k, s.rising);
  if (j <= 10) assert.equal(await page.locator("#distance").textContent(), (j === 0 ? 1 : table[j - 1]).toFixed(3));
  if (fromLink) assert.equal(line, sharedLine(k, s.rising));
  else assert.equal(line, ownLine(k, s.rising));
  if (fromLink) {
    // sharedLine, checked above.
  } else if (k === 0) assert.equal(line, "A new deck, in order.");
  else if (k <= 3) assert.equal(line, `Riffles: ${k}. Still very ordered.`);
  else if (k >= 7 && j >= 7) assert.equal(line, `Riffles: ${k}. This order has almost certainly never existed before (52! ≈ 8×10⁶⁷).`);
  else assert.match(line, new RegExp(`^Riffles: ${k}\\. `));
  assert.equal(await page.locator("#seven").isVisible(), j >= 7, `the seven-riffles line at ${k}`);
  assert.equal(await page.locator("#own").isVisible(), fromLink, "Start your own deck");
  assert.equal(await page.locator("#share").isVisible(), k >= 1, `Share at ${k} riffles`);
  // The address holds this deck (none for a new one), and says nothing else.
  const hash = await page.evaluate(() => location.hash);
  if (k === 0) assert.ok(!(await page.evaluate(() => location.href)).includes("#"), "a new deck's address has no fragment");
  else assert.deepEqual(fromFragment(hash), { deck: s.deck, riffles: k }, "the address isn't this deck");
  // The strip shows the deck, top card first: each band in its card's colour.
  const bands = await page.locator("#strip span").evaluateAll((els) => els.map((e) => (e as HTMLElement).style.getPropertyValue("--card")));
  const cards = await page.locator("#table .card").evaluateAll((els) => els.map((e) => (e as HTMLElement).style.getPropertyValue("--card")));
  assert.deepEqual(bands, s.deck.map((c) => cards[c]), "the strip isn't the deck's order");
  return s;
}

/** Storage and cookies, as playing leaves them: nothing at all. */
async function checkNothingStored(page, context) {
  const stored = await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }));
  assert.deepEqual(stored, { local: 0, session: 0 }, "playing wrote to storage");
  assert.equal((await context.cookies()).length, 0, "playing set a cookie");
}

/** One full game, at one size and colour scheme. */
async function playFlow(label: string, opts: Opts) {
  const browser = await launch();
  const { page, context, seen, likes } = await openPage(browser, label, opts);
  await check(label, async () => {
    // The first screen: the deck in rainbow order and the Riffle button, both in view.
    await checkShown(page, 0);
    const [t, b] = [await page.locator("#table").boundingBox(), await page.locator("#riffle").boundingBox()];
    assert.ok(t.y + t.height <= opts.height, "the deck is on the first screen");
    assert.ok(b.y + b.height <= opts.height, "the Riffle button is on the first screen");
    assert.match(await page.locator("#riffle").getAttribute("class"), /bl-toy-button--invited/);
    await page.waitForSelector("#like:not([hidden])", { timeout: 5000 });
    assert.equal(await page.locator("#like-n").textContent(), "12");
    await shot(page, `${label}-new.png`);
    const history = await page.evaluate(() => history.length);

    let k = 0;
    if (opts.phone) {
      // The first touch is a swipe up across the deck: it riffles at once, and the page doesn't move.
      const cdp = await context.newCDPSession(page);
      const before = await page.evaluate(() => scrollY);
      await swipe(page, cdp, await centre(page, "#table"), { x: 10, y: -160 });
      assert.equal((await state(page)).riffles, 1, "the first swipe didn't riffle");
      assert.equal(await page.evaluate(() => scrollY), before, "swiping the deck scrolled the page");
      await checkShown(page, ++k);
      assert.equal((await state(page)).animating, true, "the riffle isn't animated");
      await page.waitForTimeout(380);
      await shot(page, `${label}-riffling.png`);
      // A sideways swipe riffles too; a tap on the deck and a tap on Riffle each riffle once.
      await swipe(page, cdp, await centre(page, "#table"), { x: -140, y: 0 });
      await checkShown(page, ++k);
      await page.tap("#table");
      await checkShown(page, ++k);
      await page.tap("#riffle");
      await checkShown(page, ++k);
      // The control: the same swipe on the heading does scroll, so the check above can see scrolling.
      await swipe(page, cdp, await centre(page, "#title"), { x: 0, y: -160 });
      assert.ok((await page.evaluate(() => scrollY)) > before, "a swipe outside the deck didn't scroll, so the swipe check proves nothing");
      assert.equal((await state(page)).riffles, k, "a swipe outside the deck riffled");
      await page.evaluate(() => scrollTo(0, 0));
      while (k < 7) {
        await page.tap("#riffle");
        await checkShown(page, ++k);
      }
    } else {
      // The first press is a click on the deck: it riffles at once.
      await page.click("#table");
      assert.equal((await state(page)).riffles, 1, "the first click didn't riffle");
      await checkShown(page, ++k);
      assert.equal((await state(page)).animating, true, "the riffle isn't animated");
      await page.waitForTimeout(380);
      await shot(page, `${label}-riffling.png`);
      // Space anywhere on the page, a drag across the deck and the Riffle button each riffle once.
      await page.keyboard.press("Space");
      await checkShown(page, ++k);
      const c = await centre(page, "#table");
      await page.mouse.move(c.x, c.y);
      await page.mouse.down();
      await page.mouse.move(c.x + 120, c.y + 10, { steps: 8 });
      await page.mouse.up();
      await checkShown(page, ++k);
      assert.equal(await scrollStill(page), 0, "Space or a drag scrolled the page");
      while (k < 7) {
        await page.click("#riffle");
        await checkShown(page, ++k);
      }
    }
    await settle(page);
    await shot(page, `${label}-riffle-1-to-7.png`);
    assert.equal(await page.evaluate(() => history.length), history, "riffles added history entries");
    // At seven the page says each thing once: the line that the order is new, the note that seven is
    // enough, and one link to the source.
    assert.equal(await page.locator("#source").getAttribute("href"), SOURCE);
    assert.equal(await page.locator(`a[href="${SOURCE}"]`).count(), 1, "the source is linked more than once");
    const text = await page.locator("main").innerText();
    for (const said of ["never existed before", "seven riffles makes", "Bayer & Diaconis"]) {
      assert.equal(text.split(said).length - 1, 1, `"${said}" said ${text.split(said).length - 1} times`);
    }
    assert.equal(await page.locator("#meter").getAttribute("aria-valuenow"), "0.666");
    await shotFull(page, `${label}-seven.png`);
    await checkNothingStored(page, context);
    // A reload keeps the deck, still the visitor's own (not "someone shuffled this deck").
    const seven = (await state(page)).deck;
    await page.reload({ waitUntil: "load" });
    assert.deepEqual((await checkShown(page, 7)).deck, seven, "a reload lost the deck");
    await page.waitForSelector("#like:not([hidden])", { timeout: 5000 });

    // New deck: back to the rainbow, in one press.
    await (opts.phone ? page.tap("#reset") : page.click("#reset"));
    await checkShown(page, 0);
    assert.equal(await page.locator("#strip").getAttribute("aria-label"), "The deck's colours in order: a smooth rainbow.");
    await settle(page);
    await checkNothingStored(page, context);

    // The heart, liked once (mocked API).
    await (opts.phone ? page.tap("#like") : page.click("#like"));
    await page.waitForFunction(() => document.querySelector("#like-n")?.textContent === "13", null, { timeout: 5000 });
    assert.ok(likes.calls.some((c) => c === "POST /api/likes/deckprint"));
    console.log(`${label}: first ${opts.phone ? "swipe" : "click"} riffled at once; 7 riffles, then New deck; heart liked`);
  });
  checkNetwork(label, seen);
  await context.close();
  await browser.close();
}

/** Keyboard only: Space with nothing focused riffles, and Space or Enter on a focused Riffle riffles once each. */
async function keyboardFlow(label: string) {
  const browser = await launch();
  const { page, context, seen } = await openPage(browser, label, { width: 1280, height: 800, scheme: "light", phone: false });
  await check(label, async () => {
    await page.keyboard.press("Space");
    await checkShown(page, 1);
    await page.focus("#riffle");
    await page.keyboard.press("Space");
    await checkShown(page, 2);
    await page.keyboard.press("Enter");
    await checkShown(page, 3);
    assert.equal(await page.evaluate(() => document.activeElement?.id), "riffle");
    assert.equal(await page.locator("#riffle").evaluate((e) => getComputedStyle(e).outlineStyle), "solid", "no focus ring on Riffle");
    // Space on New deck presses New deck, and doesn't riffle or scroll as well. New deck is below the fold,
    // so focusing it scrolls it into view: let that land, go back to the top (focus stays put), then press.
    await page.focus("#reset");
    await scrollStill(page);
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    assert.equal(await scrollStill(page), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.id), "reset");
    await page.keyboard.press("Space");
    await checkShown(page, 0);
    assert.equal(await scrollStill(page), 0, "Space on New deck scrolled the page");
    // The control: a Space the page doesn't handle does scroll from here, so the check above can see it.
    await page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur();
      addEventListener("keydown", (e) => e.stopImmediatePropagation(), { capture: true });
    });
    await page.keyboard.press("Space");
    assert.ok((await scrollStill(page)) > 0, "an unhandled Space didn't scroll, so the Space check proves nothing");
    console.log(`${label}: Space riffled from the page and from Riffle, Enter on Riffle, Space on New deck reset without scrolling`);
  });
  checkNetwork(label, seen);
  await context.close();
  await browser.close();
}

/** Reduced motion: a riffle moves the cards to their places with no animation at all. */
async function reducedFlow(label: string) {
  const browser = await launch();
  const { page, context } = await openPage(browser, label, { width: 390, height: 844, scheme: "light", phone: true, reduced: true });
  await check(label, async () => {
    await page.waitForTimeout(300);
    assert.deepEqual(await audio(page), { created: 0, starts: [] }, "audio before the first gesture");
    await page.tap("#riffle");
    await checkShown(page, 1);
    const s = await state(page);
    assert.equal(s.animating, false);
    // One short sound, not 52 clicks.
    assert.equal((await audio(page)).starts.length, 1, "reduced motion played the full run of clicks");
    await page.tap("#riffle");
    await checkShown(page, 2);
    assert.equal((await audio(page)).starts.length, 2);
    assert.equal(await page.evaluate(() => document.getAnimations().filter((a) => (a.effect as KeyframeEffect)?.target?.closest?.("#table")).length), 0, "the cards animate under reduced motion");
    await page.tap("#reset");
    await checkShown(page, 0);
    assert.equal((await state(page)).animating, false);
    assert.equal((await audio(page)).starts.length, 2, "New deck made a sound");
    await shot(page, `${label}.png`);
    console.log(`${label}: riffle and New deck moved the cards with no animation`);
  });
  await context.close();
  await browser.close();
}

// --- the deck in a link ---------------------------------------------------------------------------

/** A deck riffled k times here in Node, with a fixed seed: the deck someone sends. */
function sentDeck(k: number, seed: number) {
  const rng = seeded(seed);
  let deck = freshDeck();
  for (let i = 0; i < k; i++) deck = riffle(deck, rng).deck;
  return deck;
}

/** A deck link opens that exact deck, keeps it on reload, riffles on from it, and gives way to a new deck. */
async function linkFlow(label: string, opts: Opts) {
  const deck = sentDeck(7, 1992);
  const frag = toFragment(deck, 7);
  assert.ok(frag.length - 2 <= 40, "the order takes more than 40 characters");
  const browser = await launch();
  const { page, context, seen } = await openPage(browser, label, { ...opts, path: `/#${frag}` });
  await check(label, async () => {
    const s = await checkShown(page, 7, true);
    assert.deepEqual(s.deck, deck, "the page didn't open the sent deck");
    assert.equal(s.rising, risingSequences(deck));
    assert.equal(await page.locator("#line").textContent(), "Someone shuffled this deck 7 times. It has almost certainly never existed before.");
    const [t, b, own] = [await page.locator("#table").boundingBox(), await page.locator("#riffle").boundingBox(), await page.locator("#own").boundingBox()];
    assert.ok(t.y + t.height <= opts.height && b.y + b.height <= opts.height, "the deck and Riffle are on the first screen");
    assert.ok(own.y + own.height <= opts.height, "Start your own deck is on the first screen");
    await shot(page, `${label}-shared.png`);
    await shotFull(page, `${label}-shared-full.png`);

    // A reload keeps it.
    await page.reload({ waitUntil: "load" });
    assert.deepEqual((await checkShown(page, 7, true)).deck, deck, "a reload lost the deck");

    // Riffling it carries on from it: riffle 8 of the same deck, now this visitor's own.
    const history = await page.evaluate(() => history.length);
    await (opts.phone ? page.tap("#riffle") : page.click("#riffle"));
    const after = await checkShown(page, 8, false);
    assert.notDeepEqual(after.deck, deck, "the riffle didn't move the deck");
    assert.equal(await page.evaluate(() => history.length), history, "a riffle added a history entry");
    await settle(page);

    // Start your own deck: back to a new deck, with nothing in the address.
    await page.goto(new URL(`/#${toFragment(sentDeck(3, 7), 3)}`, base).href, { waitUntil: "load" });
    await page.reload({ waitUntil: "load" });
    await checkShown(page, 3, true);
    assert.equal(await page.locator("#line").textContent(), "Someone shuffled this deck 3 times. Still very ordered.");
    await (opts.phone ? page.tap("#own") : page.click("#own"));
    await checkShown(page, 0);
    assert.equal(await page.evaluate(() => document.activeElement?.id), "riffle", "focus after Start your own deck");
    await settle(page);

    // Another deck's link pasted into the same tab only changes the fragment: the page shows it.
    await page.evaluate((f) => { location.hash = f; }, toFragment(deck, 7));
    await page.waitForFunction(() => window.__deckprint.fromLink(), null, { timeout: 3000 });
    assert.deepEqual((await checkShown(page, 7, true)).deck, deck);
    await checkNothingStored(page, context);
    console.log(`${label}: the sent deck opened, kept on reload, riffled on to 8, gave way to a new deck`);
  });
  checkNetwork(label, seen);
  await context.close();
  await browser.close();
}

/** Broken or tampered fragments: a new deck, quietly, with the fragment gone and nothing printed. */
async function brokenLinks(label: string) {
  const order = encodeOrder(sentDeck(7, 5));
  const three = [...freshDeck().slice(34), ...freshDeck().slice(17, 34), ...freshDeck().slice(0, 17)];
  const bad = [
    `7.${order.slice(1)}`, // too short
    `7.${order}A`, // too long
    `7.${order.slice(1)}*`, // a character outside the alphabet
    `7.${"_".repeat(38)}`, // past 52!
    `0.${order}`, // no riffles
    `1.${encodeOrder(three)}`, // three rising sequences from one riffle
    `hello`,
    `7.${order}<img src=x onerror=alert(1)>`,
  ];
  const browser = await launch();
  const { page, context, seen } = await openPage(browser, label, { width: 390, height: 844, scheme: "light", phone: true });
  await check(label, async () => {
    for (const f of bad) {
      await page.goto(new URL(`/#${f}`, base).href, { waitUntil: "load" });
      await page.reload({ waitUntil: "load" }); // a fresh load, not just a hash change
      await checkShown(page, 0);
      assert.equal(await page.locator("#own").isVisible(), false);
      assert.equal(await page.locator("#line").textContent(), "A new deck, in order.", `for #${f}`);
    }
    // And a good link after all that still opens.
    await page.goto(new URL(`/#7.${order}`, base).href, { waitUntil: "load" });
    await page.reload({ waitUntil: "load" });
    await checkShown(page, 7, true);
    await page.tap("#riffle");
    await checkShown(page, 8);

    // The same fragments typed or pasted into the open tab, with no reload (a hash change): a new deck,
    // and the address cleared to match it, whether the tab held a deck of the visitor's own or a sent one.
    for (const f of [...bad, "", "#"]) {
      await page.tap("#riffle");
      await page.evaluate((f) => { location.hash = f; }, f);
      await page.waitForTimeout(80);
      await checkShown(page, 0);
      assert.equal(await page.locator("#line").textContent(), "A new deck, in order.", `typed #${f}`);
    }
    await page.evaluate((f) => { location.hash = f; }, `7.${order}`);
    await page.waitForFunction(() => window.__deckprint.fromLink(), null, { timeout: 3000 });
    await page.evaluate(() => { location.hash = "not-a-deck"; });
    await page.waitForFunction(() => !location.href.includes("#"), null, { timeout: 3000 });
    await checkShown(page, 0);
    await shot(page, `${label}-typed-bad-hash.png`);
    console.log(`${label}: ${bad.length} broken or tampered fragments opened a new deck quietly, on load and typed into the tab`);
  });
  checkNetwork(label, seen);
  await context.close();
  await browser.close();
}

// --- sharing ----------------------------------------------------------------------------------------

/** A PNG's width and height, from its header. */
const pngSize = (b: Buffer) => {
  assert.equal(b.toString("latin1", 1, 4), "PNG", "not a PNG");
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

/** Reads the picture's strip back, one pixel at each band's middle, against the cards' own colours. */
async function checkPicture(page, bytes: Buffer, deck: number[]) {
  assert.deepEqual(pngSize(bytes), [PICTURE.width, PICTURE.height]);
  const edges = bandEdges(52, PICTURE.strip.x, PICTURE.strip.w);
  const mids = edges.slice(0, 52).map((e, i) => Math.floor((e + edges[i + 1]) / 2));
  const y = PICTURE.strip.y + Math.floor(PICTURE.strip.h / 2);
  const off = await page.evaluate(
    async ({ bytes, mids, y, deck }) => {
      const img = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
      const c = new OffscreenCanvas(img.width, img.height);
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      // Each card's colour as a canvas paints it: the --card the page gives its strip band.
      const colour = (css: string) => {
        const p = new OffscreenCanvas(1, 1).getContext("2d");
        p.fillStyle = css;
        p.fillRect(0, 0, 1, 1);
        return [...p.getImageData(0, 0, 1, 1).data.slice(0, 3)];
      };
      const bands = [...document.querySelectorAll("#table .card")].map((e) => (e as HTMLElement).style.getPropertyValue("--card"));
      let worst = 0;
      mids.forEach((x, i) => {
        const got = [...g.getImageData(x, y, 1, 1).data.slice(0, 3)];
        const want = colour(bands[deck[i]]);
        worst = Math.max(worst, ...got.map((v, j) => Math.abs(v - want[j])));
      });
      return worst;
    },
    { bytes: [...bytes], mids, y, deck },
  );
  assert.ok(off <= 3, `the picture's strip is off the deck's colours by up to ${off}`);
}

/** Share with a share sheet: the link and a PNG of this deck go to it, and nothing is copied or said. */
async function shareSheetFlow(label: string, opts: Opts) {
  const browser = await launch();
  const { page, context, seen } = await openPage(browser, label, { ...opts, webShare: true });
  await check(label, async () => {
    assert.equal(await page.locator("#share").isVisible(), false, "Share before the first riffle");
    for (let k = 1; k <= 7; k++) {
      await (opts.phone ? page.tap("#riffle") : page.click("#riffle"));
      await checkShown(page, k);
    }
    await settle(page);
    const s = await state(page);
    await page.locator("#share").scrollIntoViewIfNeeded();
    await shot(page, `${label}-share-button.png`);
    await (opts.phone ? page.tap("#share") : page.click("#share"));
    await page.waitForFunction(() => (window as any).__shared?.length === 1, null, { timeout: 5000 });
    const [sent] = await page.evaluate(() => (window as any).__shared);
    assert.equal(sent.url, await page.evaluate(() => location.href), "the shared link isn't the page's address");
    assert.deepEqual(fromFragment(new URL(sent.url).hash), { deck: s.deck, riffles: 7 }, "the shared link isn't this deck");
    assert.equal(sent.title, "Deckprint");
    assert.equal(sent.text, "I riffled this deck 7 times. It has almost certainly never existed before.");
    assert.equal(sent.files.length, 1, "no picture handed to the share sheet");
    assert.equal(sent.files[0].isFile, true);
    assert.equal(sent.files[0].type, "image/png");
    assert.equal(sent.files[0].name, "deckprint-7-riffles.png");
    const png = Buffer.from(sent.files[0].bytes);
    writeFileSync(join(out, `${label}-share.png`), png);
    await checkPicture(page, png, s.deck);
    assert.equal(await page.locator("#share-note").textContent(), "", "the page spoke after the share sheet");
    assert.equal(await page.locator("#download-row").isVisible(), false);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "", "the link was copied as well");
    await checkNothingStored(page, context);
    console.log(`${label}: the share sheet got this deck's link and a ${png.length}-byte PNG of its strip`);
  });
  checkNetwork(label, seen);
  await context.close();
  await browser.close();
}

/** Share with no share sheet: the link is copied and said so, and the PNG downloads from a link. */
async function copyFlow(label: string, opts: Opts) {
  const browser = await launch();
  const { page, context, seen } = await openPage(browser, label, opts);
  await check(label, async () => {
    await page.evaluate(() => navigator.clipboard.writeText(""));
    for (let k = 1; k <= 3; k++) {
      await (opts.phone ? page.tap("#riffle") : page.click("#riffle"));
      await checkShown(page, k);
    }
    await settle(page);
    const s = await state(page);
    await (opts.phone ? page.tap("#share") : page.click("#share"));
    await page.waitForFunction(() => document.querySelector("#share-note")?.textContent !== "", null, { timeout: 5000 });
    assert.equal(await page.locator("#share-note").textContent(), "Link copied. Whoever opens it sees this exact deck.");
    assert.match(await page.locator("#share-note").getAttribute("class"), /\bbl-message\b.*\bbl-message--ok\b/);
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(copied, await page.evaluate(() => location.href));
    assert.deepEqual(fromFragment(new URL(copied).hash), { deck: s.deck, riffles: 3 }, "the copied link isn't this deck");
    assert.ok(await page.locator("#download").isVisible(), "no way to download the picture");
    await page.locator("#download-row").scrollIntoViewIfNeeded();
    await shot(page, `${label}-copied.png`);
    const [download] = await Promise.all([page.waitForEvent("download"), opts.phone ? page.tap("#download") : page.click("#download")]);
    assert.equal(download.suggestedFilename(), "deckprint-3-riffles.png");
    const file = join(out, `${label}-download.png`);
    await download.saveAs(file);
    await checkPicture(page, readFileSync(file), s.deck);
    // The link opens the same deck in a new tab.
    const other = await context.newPage();
    await other.goto(copied, { waitUntil: "load" });
    assert.deepEqual((await checkShown(other, 3, true)).deck, s.deck, "the copied link opened another deck");
    await other.close();
    // A riffle makes the picture and the message stale: both go.
    await (opts.phone ? page.tap("#riffle") : page.click("#riffle"));
    await checkShown(page, 4);
    assert.equal(await page.locator("#share-note").textContent(), "");
    assert.equal(await page.locator("#download-row").isVisible(), false);
    await checkNothingStored(page, context);
    console.log(`${label}: the link was copied and confirmed, and the PNG of its strip downloaded`);
  });
  checkNetwork(label, seen);
  await context.close();
  await browser.close();
}

/** The heart stays hidden when the like API is down or slow, and the deck still riffles. */
async function likesQuiet(mode: LikeMode) {
  const label = `likes-${mode}`;
  const browser = await launch();
  const { page, context } = await openPage(browser, label, { width: 1280, height: 800, scheme: "light", phone: false, likes: mode });
  await check(label, async () => {
    await page.click("#riffle");
    await checkShown(page, 1);
    await page.waitForTimeout(mode === "slow" ? 6500 : 300);
    assert.ok(await page.locator("#like").isHidden(), "the heart showed without counts");
  });
  await context.close();
  await browser.close();
}

/**
 * A link may carry any riffle count, so a deck in factory order, or nearly, can claim seven or more. The
 * check-my-deck view judges it by its own order: no never-existed card, no seven note, and the distance
 * and bar for the riffles its rising sequences allow.
 */
async function tidyClaims(label: string) {
  const claims = [
    { k: 7, deck: freshDeck() },
    { k: 9999, deck: freshDeck() },
    { k: 8, deck: sentDeck(1, 3) },
    { k: 12, deck: sentDeck(3, 11) },
    { k: 7, deck: sentDeck(4, 4) },
  ];
  const browser = await launch();
  const { page, context, seen } = await openPage(browser, label, { width: 390, height: 844, scheme: "light", phone: true });
  await check(label, async () => {
    for (const { k, deck } of claims) {
      await page.goto(new URL(`/#${toFragment(deck, k)}`, base).href, { waitUntil: "load" });
      await page.reload({ waitUntil: "load" });
      const s = await checkShown(page, k, true);
      assert.deepEqual(s.deck, deck);
      assert.ok(s.rising < 17);
      const text = await page.locator("main").innerText();
      assert.doesNotMatch(text, /never existed/, `${k} riffles claimed for ${s.rising} rising sequences`);
      assert.equal(await page.locator("#seven").isVisible(), false);
      assert.equal(await page.locator("body").getAttribute("data-riffles"), String(judgedRiffles(k, s.rising)));
      if (s.rising === 1) {
        assert.equal(await page.locator("#line").textContent(), `Someone shuffled this deck ${k} times. Still in order.`);
        assert.equal(await page.locator("#meter").getAttribute("aria-valuenow"), "0.000");
      }
      await shot(page, `${label}-${k}-riffles-${s.rising}-rising.png`);
    }
    // An honest seven from a link keeps its card.
    await page.goto(new URL(`/#${toFragment(sentDeck(7, 1992), 7)}`, base).href, { waitUntil: "load" });
    await page.reload({ waitUntil: "load" });
    await checkShown(page, 7, true);
    assert.match(await page.locator("#line").textContent(), /never existed before/);
    console.log(`${label}: ${claims.length} tidy decks claiming 7 to 9999 riffles got no never-existed card`);
  });
  checkNetwork(label, seen);
  await context.close();
  await browser.close();
}

/**
 * Shared on, a factory-order deck from a link claiming 9 or 9999 riffles is worded by its order everywhere:
 * the page, the words and picture handed to the share sheet, and the picture's file name (lab#191).
 */
async function tidyShareFlow(label: string) {
  const browser = await launch();
  const { page, context, seen } = await openPage(browser, label, { width: 390, height: 844, scheme: "light", phone: true, webShare: true });
  await check(label, async () => {
    for (const k of [9, 9999]) {
      const deck = freshDeck();
      await page.goto(new URL(`/#${toFragment(deck, k)}`, base).href, { waitUntil: "load" });
      await page.reload({ waitUntil: "load" });
      await checkShown(page, k, true);
      assert.equal(await page.locator("#line").textContent(), `Someone shuffled this deck ${k} times. Still in order.`);
      assert.equal(await page.locator("body").getAttribute("data-riffles"), "0");
      await page.evaluate(() => ((window as any).__shared = []));
      await page.locator("#share").scrollIntoViewIfNeeded();
      await page.tap("#share");
      await page.waitForFunction(() => (window as any).__shared?.length === 1, null, { timeout: 5000 });
      const [sent] = await page.evaluate(() => (window as any).__shared);
      assert.deepEqual(fromFragment(new URL(sent.url).hash), { deck, riffles: k }, "the shared link isn't this deck");
      assert.equal(sent.text, "This deck is still in order. Riffle it on from here.", `the words sent for a tidy deck claiming ${k}`);
      assert.equal(sent.files[0].name, "deckprint-0-riffles.png");
      const png = Buffer.from(sent.files[0].bytes);
      writeFileSync(join(out, `${label}-${k}-share.png`), png);
      await checkPicture(page, png, deck);
    }
    console.log(`${label}: factory-order decks claiming 9 and 9999 riffles were shared as still in order`);
  });
  checkNetwork(label, seen);
  await context.close();
  await browser.close();
}

/** Share tapped twice quickly, with a share sheet that stays open: it opens once, and nothing is copied. */
async function doubleShareFlow(label: string, opts: Opts) {
  const browser = await launch();
  const { page, context, seen } = await openPage(browser, label, { ...opts, webShare: true, shareDelay: 900 });
  await check(label, async () => {
    for (let k = 1; k <= 2; k++) {
      await (opts.phone ? page.tap("#riffle") : page.click("#riffle"));
      await checkShown(page, k);
    }
    await settle(page);
    await page.locator("#share").scrollIntoViewIfNeeded();
    if (opts.phone) {
      await page.tap("#share");
      // Share is busy now (aria-disabled), which Playwright would wait out: force the second tap through,
      // as a quick finger would.
      await page.tap("#share", { force: true });
    } else await page.dblclick("#share");
    assert.equal(await page.locator("#share").getAttribute("aria-disabled"), "true", "Share isn't busy while the sheet is open");
    const look = () => page.locator("#share").evaluate((e) => [getComputedStyle(e).opacity, getComputedStyle(e).cursor].join(" "));
    assert.equal(await look(), "0.72 progress", "Share doesn't look busy while the sheet is open");
    await shot(page, `${label}-share-busy.png`);
    await page.waitForFunction(() => (window as any).__shared?.length === 1, null, { timeout: 5000 });
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => (window as any).__shareCalls), 1, "the second tap reached the share sheet");
    assert.equal(await page.evaluate(() => (window as any).__shared.length), 1);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "", "the second tap fell back to copying");
    assert.equal(await page.locator("#share-note").textContent(), "", "the page spoke after the share sheet");
    assert.equal(await page.locator("#download-row").isVisible(), false);
    assert.equal(await page.locator("#share").getAttribute("aria-disabled"), null, "Share stayed busy");
    assert.equal(await look(), "1 pointer", "Share still looks busy");
    // And once the sheet has closed, Share opens it again.
    await (opts.phone ? page.tap("#share") : page.click("#share"));
    await page.waitForFunction(() => (window as any).__shared?.length === 2, null, { timeout: 5000 });
    console.log(`${label}: Share tapped twice opened the share sheet once, copied nothing, then worked again`);
  });
  checkNetwork(label, seen);
  await context.close();
  await browser.close();
}

/**
 * The riffle's sound: no audio at all before the first gesture; then one click per card, timed to the
 * cards landing; Mute (a bl-link with aria-pressed) silences it and unmutes it, and stores nothing.
 */
async function soundFlow(label: string, opts: Opts) {
  const browser = await launch();
  const { page, context, seen } = await openPage(browser, label, opts);
  await check(label, async () => {
    await page.waitForTimeout(600);
    assert.deepEqual(await audio(page), { created: 0, starts: [] }, "audio before the first gesture");
    const mute = page.locator("#mute");
    assert.match(await mute.getAttribute("class"), /\bbl-link\b/);
    assert.equal(await mute.getAttribute("aria-pressed"), "false");
    assert.equal(await mute.textContent().then((t) => t.trim()), "Mute");
    const press = (sel: string) => (opts.phone ? page.tap(sel) : page.click(sel));

    await press("#riffle");
    await checkShown(page, 1);
    let a = await audio(page);
    assert.equal(a.created, 1, "one audio context, made at the first gesture");
    assert.equal(a.starts.length, 52, "one click per card");
    // Each click as its card lands: the gaps between clicks are the gaps between landings.
    const gaps = a.starts.slice(1).map((t, i) => t - a.starts[i]);
    const want = Array.from({ length: 51 }, (_, i) => (clickAt(i + 1, 52) - clickAt(i, 52)) / 1000);
    gaps.forEach((g, i) => assert.ok(Math.abs(g - want[i]) < 0.004, `click ${i + 1} is ${g}s after the one before, not ${want[i]}s`));
    assert.ok(a.starts[0] > 0.3 && a.starts[0] < 0.6 && a.starts[51] < 1.0, `the clicks run ${a.starts[0]}s to ${a.starts[51]}s into the riffle`);

    // Muted: the next riffles are silent; unmuted, the sound comes back. Space still riffles.
    await press("#mute");
    assert.equal(await mute.getAttribute("aria-pressed"), "true");
    assert.equal(await page.evaluate(() => window.__deckprint.muted()), true);
    await press("#riffle");
    await page.keyboard.press("Space").catch(() => {});
    const k = (await state(page)).riffles;
    assert.ok(k >= 2);
    assert.equal((await audio(page)).starts.length, 52, "a muted riffle made a sound");
    await page.locator("#mute").scrollIntoViewIfNeeded();
    await shot(page, `${label}-muted.png`);
    await press("#mute");
    assert.equal(await mute.getAttribute("aria-pressed"), "false");
    await press("#riffle");
    a = await audio(page);
    assert.equal(a.starts.length, 104, "unmuted, the riffle is silent");
    assert.equal(a.created, 1);
    await checkNothingStored(page, context);
    // Mute is for this page load only: a reload starts with sound on again.
    await press("#mute");
    await page.reload({ waitUntil: "load" });
    assert.equal(await page.locator("#mute").getAttribute("aria-pressed"), "false", "mute was remembered");
    await checkNothingStored(page, context);
    console.log(`${label}: no audio before the first gesture; 52 clicks per riffle on the cards' clock; mute silenced it and stored nothing`);
  });
  checkNetwork(label, seen);
  await context.close();
  await browser.close();
}

/** The narrowest phone, 320 px: nothing spills sideways, the controls sit side by side, the swipe stays on the deck. */
async function narrowFlow(label: string) {
  const width = 320;
  const browser = await launch();
  const { page, context, seen } = await openPage(browser, label, { width, height: 568, scheme: "light", phone: true });
  await check(label, async () => {
    const fits = async (when: string) => {
      assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= width, `the page is wider than ${width} px ${when}`);
      for (const sel of ["#title", "#table", "#riffle", "#mute", "#line", ".figures", "#strip", ".actions", "footer"]) {
        const b = await page.locator(sel).boundingBox();
        if (!b) continue;
        assert.ok(b.x >= 0 && b.x + b.width <= width + 0.5, `${sel} spills sideways ${when} (${b.x} to ${b.x + b.width})`);
      }
    };
    await fits("on a new deck");
    // Rising sequences wraps at this width; the two figures still sit on one line.
    const [riffles, rising] = [await page.locator("#riffles").boundingBox(), await page.locator("#rising").boundingBox()];
    assert.ok(Math.abs(riffles.y - rising.y) < 0.5, `the figures don't line up (${riffles.y} and ${rising.y})`);
    const [r, m] = [await page.locator("#riffle").boundingBox(), await page.locator("#mute").boundingBox()];
    assert.ok(m.x >= r.x + r.width, "Mute overlaps Riffle");
    assert.ok(m.height >= 44 && m.width >= 44, "Mute is smaller than a fingertip");
    assert.ok(r.y + r.height <= 568, "Riffle is off the first screen");
    // No tap flash on the deck and the controls; no double-tap zoom wait on the buttons.
    for (const sel of ["#table", "#riffle", "#mute", "#reset"]) {
      assert.equal(await page.locator(sel).evaluate((e) => getComputedStyle(e).getPropertyValue("-webkit-tap-highlight-color")), "rgba(0, 0, 0, 0)", `${sel} flashes when tapped`);
    }
    for (const sel of ["#riffle", "#mute", "#reset", "#share"]) {
      assert.equal(await page.locator(sel).evaluate((e) => getComputedStyle(e).touchAction), "manipulation", `${sel} waits for a double-tap zoom`);
    }
    const cdp = await context.newCDPSession(page);
    const before = await page.evaluate(() => scrollY);
    await swipe(page, cdp, await centre(page, "#table"), { x: 0, y: -140 });
    assert.equal(await page.evaluate(() => scrollY), before, "swiping the deck scrolled the page");
    let k = 1;
    await checkShown(page, k);
    while (k < 7) {
      await page.tap("#riffle");
      await checkShown(page, ++k);
    }
    await settle(page);
    await fits("after seven riffles");
    await shot(page, `${label}-seven.png`);
    await shotFull(page, `${label}-seven-full.png`);
    console.log(`${label}: nothing spills at ${width} px; Mute beside Riffle; no tap flash; the swipe doesn't scroll`);
  });
  checkNetwork(label, seen);
  await context.close();
  await browser.close();
}

// --- the 404 page ------------------------------------------------------------------------------
// 404.html is built on its own (vite.404.config.ts) without the app's style.css, so it carries its own
// page layout (src/notfound.css). Its body fills the window, so no other background shows below it, and
// the footer sits at the bottom.
async function notFoundFlow(label: string, opts: Opts) {
  const browser = await launch();
  const { page, context, seen } = await openPage(browser, label, { ...opts, path: "/404.html" });
  await check(label, async () => {
    await shot(page, `${label}.png`);
    assert.equal(await page.locator("h1").textContent(), "Nothing here.");
    const m = await page.evaluate(() => ({
      body: document.body.getBoundingClientRect().height,
      footer: document.querySelector("footer").getBoundingClientRect().bottom,
      view: innerHeight,
      scroll: document.documentElement.scrollHeight,
    }));
    assert.ok(m.body >= m.view - 0.5, `the body is ${m.body} px tall in a ${m.view} px window`);
    assert.ok(Math.abs(m.footer - m.view) <= 1, `the footer ends at ${m.footer} px, not at the window's bottom (${m.view} px)`);
    assert.ok(m.scroll <= m.view, `the page scrolls (${m.scroll} px in a ${m.view} px window)`);
    console.log(`${label}: the body fills the ${m.view} px window; the footer sits at the bottom`);
  });
  checkNetwork(label, seen);
  await context.close();
  await browser.close();
}

// --- usage events (lab#71) ---------------------------------------------------------------------
// On localhost the shared script is never fetched. Here Deckprint runs under a made-up
// deckprint.playtest.brightloopapps.com, answered by the local server, with the hub's built script served
// from LAB_ANALYTICS_JS (never the live one) and PostHog answered here, so nothing reaches it. Seven
// riffles, a New deck and seven more send exactly $pageview, play_started and play_finished, once each.
// With Do Not Track the script isn't even fetched.
const ANALYTICS_JS = process.env.LAB_ANALYTICS_JS || join(homedir(), "brightloop-lab/lab/hub/public/analytics/v1.js");

function decodeEvents(body: Buffer | null) {
  if (!body?.length) return [];
  let text = body[0] === 0x1f ? gunzipSync(body).toString() : body.toString();
  if (text.startsWith("data=")) text = Buffer.from(decodeURIComponent(text.slice(5)), "base64").toString();
  const v = JSON.parse(text);
  return Array.isArray(v) ? v : (v.batch ?? [v]);
}

async function analyticsRun(label: string, dnt: string | null) {
  if (!existsSync(ANALYTICS_JS)) return fail(`analytics: no shared script at ${ANALYTICS_JS}: build it in the lab's hub with npm run bundle, or set LAB_ANALYTICS_JS`);
  const script = readFileSync(ANALYTICS_JS);
  const host = "deckprint.playtest.brightloopapps.com";
  const { hostname, port } = new URL(base);
  const site = `http://${host}${port ? `:${port}` : ""}`;
  const browser = await launch([`--host-resolver-rules=MAP ${host} ${hostname}`]);
  const probe = await browser.newPage();
  // posthog skips automated browsers, so the browser has to look like a person's.
  const userAgent = (await probe.evaluate(() => navigator.userAgent)).replace("HeadlessChrome", "Chrome");
  await probe.close();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, userAgent });
  await ctx.addInitScript(
    (dnt) => {
      Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false });
      Object.defineProperty(Navigator.prototype, "userAgentData", { get: () => undefined });
      Object.defineProperty(Navigator.prototype, "doNotTrack", { get: () => dnt, configurable: true });
      // Brave turns Global Privacy Control on by default; this run is about Do Not Track alone.
      Object.defineProperty(Navigator.prototype, "globalPrivacyControl", { get: () => false, configurable: true });
    },
    dnt,
  );
  const r = { events: [] as any[], bodies: [] as Buffer[], scripts: 0, hosts: new Set<string>() };
  await ctx.route(`${LAB}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/analytics/v1.js") {
      r.scripts++;
      return route.fulfill({ contentType: "text/javascript", body: script });
    }
    if (url.pathname === "/api/likes") return route.fulfill({ headers: { "access-control-allow-origin": site }, contentType: "application/json", body: JSON.stringify({ deckprint: { total: 3, week: 1 } }) });
    fail(`${label}: the page asked ${url.href}`);
    return route.abort();
  });
  await ctx.route((u) => /(^|\.)posthog\.com$/.test(u.hostname), async (route) => {
    const req = route.request();
    if (new URL(req.url()).hostname !== "eu.i.posthog.com") {
      fail(`${label}: analytics contacted ${req.url()}`);
      return route.abort();
    }
    const body = req.postDataBuffer();
    if (body) r.bodies.push(body);
    try {
      r.events.push(...decodeEvents(body));
    } catch (e) {
      fail(`${label}: couldn't read what analytics sent: ${e.message}`);
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: '{"status":"Ok"}' });
  });
  const page = await ctx.newPage();
  page.on("request", (q) => {
    const u = new URL(q.url());
    if (u.protocol.startsWith("http")) r.hosts.add(u.hostname);
  });
  page.on("console", (m) => m.type() === "error" && fail(`${label}: console error: ${m.text()}`));
  page.on("pageerror", (e) => fail(`${label}: page error: ${e.message}`));
  await check(label, async () => {
    await page.goto(`${site}/`, { waitUntil: "load" });
    for (let i = 0; i < 7; i++) await page.click("#riffle");
    await page.click("#reset");
    for (let i = 0; i < 8; i++) await page.click("#riffle");
    assert.equal(await page.evaluate(() => window.__deckprint.riffles()), 8);
    const order = (await page.evaluate(() => location.hash)).split(".")[1];
    if (!dnt) {
      // No share sheet here, and no clipboard on a plain http address: Share falls back to the copy path.
      await page.click("#share");
      await page.waitForSelector("#download", { state: "visible" });
      const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#download")]);
      await dl.cancel().catch(() => {});
    }
    if (dnt) {
      await page.waitForTimeout(1500);
      assert.equal(r.scripts, 0, "the page fetched the analytics script under Do Not Track");
      assert.equal(await page.evaluate(() => window.labAnalytics === undefined), true);
      assert.ok(!r.hosts.has("eu.i.posthog.com"), "PostHog was contacted under Do Not Track");
      return;
    }
    await page.waitForFunction(() => performance.getEntriesByType("resource").some((e) => e.name.endsWith("/analytics/v1.js")), null, { timeout: 8000 });
    const want = ['$pageview {}', 'deck_shared {"method":"copy"}', 'deck_shared {"method":"download"}', "play_finished {}", "play_started {}"];
    const ours = (e) => Object.fromEntries(Object.entries(e.properties ?? {}).filter(([k]) => !k.startsWith("$") && !["token", "distinct_id", "project"].includes(k)));
    const deadline = Date.now() + 10000;
    while (r.events.length < want.length && Date.now() < deadline) await page.waitForTimeout(250);
    await page.waitForTimeout(1500); // anything sent twice would arrive by now
    const seen = r.events.map((e) => `${e.event} ${JSON.stringify(ours(e))}`).sort();
    assert.deepEqual(seen, want, `sent ${seen.join(", ")}`);
    for (const e of r.events) {
      assert.equal(e.properties?.project, "deckprint");
      assert.equal(e.properties?.$cookieless_mode, true, `${e.event} isn't cookieless`);
    }
    for (const body of r.bodies) assert.ok(body.length < 8000, `an analytics request of ${body.length} bytes`);
    // The deck in the address never reaches analytics.
    assert.ok(!JSON.stringify(r.events).includes(order), "the deck's order went to analytics");
    assert.equal((await ctx.cookies()).length, 0, "analytics set a cookie");
    const stored = await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }));
    assert.deepEqual(stored, { local: 0, session: 0 }, "analytics wrote to storage");
    console.log(`${label}: ${seen.join(", ")}`);
  });
  for (const h of r.hosts) if (![host, new URL(LAB).hostname, "eu.i.posthog.com"].includes(h)) fail(`${label}: the page contacted ${h}`);
  await ctx.close();
  await browser.close();
}

// --- run --------------------------------------------------------------------------------------------
const PHONE = { width: 390, height: 844, phone: true };
const LAPTOP = { width: 1280, height: 800, phone: false };
await playFlow("phone-light", { ...PHONE, scheme: "light" });
await playFlow("phone-dark", { ...PHONE, scheme: "dark" });
await playFlow("laptop-light", { ...LAPTOP, scheme: "light" });
await playFlow("laptop-dark", { ...LAPTOP, scheme: "dark" });
await keyboardFlow("keyboard-laptop-light");
await linkFlow("link-phone-light", { ...PHONE, scheme: "light" });
await linkFlow("link-laptop-dark", { ...LAPTOP, scheme: "dark" });
await brokenLinks("broken-links");
await tidyClaims("tidy-claims");
await tidyShareFlow("tidy-share");
await shareSheetFlow("share-sheet-phone-light", { ...PHONE, scheme: "light" });
await shareSheetFlow("share-sheet-laptop-dark", { ...LAPTOP, scheme: "dark" });
await copyFlow("copy-phone-dark", { ...PHONE, scheme: "dark" });
await copyFlow("copy-laptop-light", { ...LAPTOP, scheme: "light" });
await doubleShareFlow("double-share-phone-light", { ...PHONE, scheme: "light" });
await doubleShareFlow("double-share-laptop-dark", { ...LAPTOP, scheme: "dark" });
await soundFlow("sound-phone-dark", { ...PHONE, scheme: "dark" });
await soundFlow("sound-laptop-light", { ...LAPTOP, scheme: "light" });
await narrowFlow("phone-320-light");
await reducedFlow("reduced-motion-phone-light");
await notFoundFlow("404-phone-light", { ...PHONE, scheme: "light" });
await notFoundFlow("404-phone-dark", { ...PHONE, scheme: "dark" });
await notFoundFlow("404-desktop-light", { width: 1280, height: 900, phone: false, scheme: "light" });
await notFoundFlow("404-desktop-dark", { width: 1280, height: 900, phone: false, scheme: "dark" });
await likesQuiet("down");
await likesQuiet("slow");
await analyticsRun("analytics", null);
await analyticsRun("analytics do not track", "1");

if (failures.length) {
  console.error("PLAYTEST FAIL\n- " + [...new Set(failures)].join("\n- "));
  process.exit(1);
}
console.log(`PLAYTEST PASS (screenshots in ${out})`);

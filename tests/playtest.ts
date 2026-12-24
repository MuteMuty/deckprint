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
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { homedir } from "node:os";
import { gunzipSync } from "node:zlib";
import assert from "node:assert/strict";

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

declare global { interface Window { __deckprint?: any; labAnalytics?: any } }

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
type Opts = { width: number; height: number; scheme: "light" | "dark"; phone: boolean; likes?: LikeMode; reduced?: boolean };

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
  const page = await context.newPage();
  const seen: Seen[] = [];
  let loaded = false;
  page.on("request", (r) => seen.push({ url: r.url(), method: r.method(), body: r.postDataBuffer()?.length ?? 0, after: loaded }));
  page.on("websocket", (ws) => fail(`${name}: the page opened a WebSocket to ${ws.url()}`));
  const downLine = (t: string) => opts.likes === "down" && /Failed to load resource: net::ERR_FAILED/.test(t);
  page.on("console", (m) => m.type() === "error" && !downLine(m.text()) && fail(`${name}: console error: ${m.text()}`));
  page.on("pageerror", (e) => fail(`${name}: page error: ${e.message}`));
  await page.goto(base, { waitUntil: "load" });
  loaded = true;
  return { page, context, seen, likes };
}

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
}));
const shot = (page, file: string) => page.screenshot({ path: join(out, file) });
const shotFull = (page, file: string) => page.screenshot({ path: join(out, file), fullPage: true });
/** Waits for a riffle's cards to land, so a picture shows the fan. */
const settle = (page) => page.waitForFunction(() => !window.__deckprint.animating(), null, { timeout: 5000 });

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
async function checkShown(page, k: number) {
  const s = await state(page);
  assert.equal(s.riffles, k, "riffle count");
  assert.ok(s.rising >= 1 && s.rising <= 2 ** k, `${s.rising} rising sequences after ${k} riffles`);
  assert.deepEqual([...s.deck].sort((a, b) => a - b), Array.from({ length: 52 }, (_, i) => i), "the deck isn't the 52 cards");
  assert.deepEqual(s.drawn, s.deck, "the fan isn't drawn in the deck's order");
  assert.equal(await page.locator("#riffles").textContent(), String(k));
  assert.equal(await page.locator("#rising").textContent(), String(s.rising));
  const line = await page.locator("#line").textContent();
  const table = [1, 1, 1, 1, 0.924, 0.614, 0.334, 0.167, 0.085, 0.043];
  if (k <= 10) assert.equal(await page.locator("#distance").textContent(), (k === 0 ? 1 : table[k - 1]).toFixed(3));
  if (k === 0) assert.equal(line, "A new deck, in order.");
  else if (k <= 3) assert.equal(line, `Riffles: ${k}. Still very ordered.`);
  else if (k >= 7) assert.equal(line, `Riffles: ${k}. This order has almost certainly never existed before (52! ≈ 8×10⁶⁷).`);
  else assert.match(line, new RegExp(`^Riffles: ${k}\\. `));
  assert.equal(await page.locator("#seven").isVisible(), k >= 7, `the seven-riffles line at ${k}`);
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
      assert.equal(await page.evaluate(() => scrollY), 0, "Space or a drag scrolled the page");
      while (k < 7) {
        await page.click("#riffle");
        await checkShown(page, ++k);
      }
    }
    await settle(page);
    await shot(page, `${label}-riffle-1-to-7.png`);
    assert.equal(await page.locator("#seven a").getAttribute("href"), SOURCE);
    assert.equal(await page.locator("#source").getAttribute("href"), SOURCE);
    assert.equal(await page.locator("#meter").getAttribute("aria-valuenow"), "0.666");
    await shotFull(page, `${label}-seven.png`);
    await checkNothingStored(page, context);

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
    // Space on New deck presses New deck, and doesn't riffle as well.
    await page.focus("#reset");
    await page.keyboard.press("Space");
    await checkShown(page, 0);
    assert.equal(await page.evaluate(() => scrollY), 0, "Space scrolled the page");
    console.log(`${label}: Space riffled from the page and from Riffle, Enter on Riffle, Space on New deck reset`);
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
    await page.tap("#riffle");
    await checkShown(page, 1);
    const s = await state(page);
    assert.equal(s.animating, false);
    assert.equal(await page.evaluate(() => document.getAnimations().filter((a) => (a.effect as KeyframeEffect)?.target?.closest?.("#table")).length), 0, "the cards animate under reduced motion");
    await page.tap("#reset");
    await checkShown(page, 0);
    assert.equal((await state(page)).animating, false);
    await shot(page, `${label}.png`);
    console.log(`${label}: riffle and New deck moved the cards with no animation`);
  });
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
    if (dnt) {
      await page.waitForTimeout(1500);
      assert.equal(r.scripts, 0, "the page fetched the analytics script under Do Not Track");
      assert.equal(await page.evaluate(() => window.labAnalytics === undefined), true);
      assert.ok(!r.hosts.has("eu.i.posthog.com"), "PostHog was contacted under Do Not Track");
      return;
    }
    await page.waitForFunction(() => performance.getEntriesByType("resource").some((e) => e.name.endsWith("/analytics/v1.js")), null, { timeout: 8000 });
    const want = ["$pageview {}", "play_finished {}", "play_started {}"];
    const ours = (e) => Object.fromEntries(Object.entries(e.properties ?? {}).filter(([k]) => !k.startsWith("$") && !["token", "distinct_id", "project"].includes(k)));
    const deadline = Date.now() + 10000;
    while (r.events.length < 3 && Date.now() < deadline) await page.waitForTimeout(250);
    await page.waitForTimeout(1500); // anything sent twice would arrive by now
    const seen = r.events.map((e) => `${e.event} ${JSON.stringify(ours(e))}`).sort();
    assert.deepEqual(seen, want, `sent ${seen.join(", ")}`);
    for (const e of r.events) {
      assert.equal(e.properties?.project, "deckprint");
      assert.equal(e.properties?.$cookieless_mode, true, `${e.event} isn't cookieless`);
    }
    for (const body of r.bodies) assert.ok(body.length < 8000, `an analytics request of ${body.length} bytes`);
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
await reducedFlow("reduced-motion-phone-light");
await likesQuiet("down");
await likesQuiet("slow");
await analyticsRun("analytics", null);
await analyticsRun("analytics do not track", "1");

if (failures.length) {
  console.error("PLAYTEST FAIL\n- " + [...new Set(failures)].join("\n- "));
  process.exit(1);
}
console.log(`PLAYTEST PASS (screenshots in ${out})`);

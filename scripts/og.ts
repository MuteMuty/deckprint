// Draws the share image, public/og.png (1200 x 630), from the HTML below in a headless browser:
//   npm run og
// The colours are the Lab theme's dark ones (src/_bl/theme.css), the face is the vendored Bricolage
// Grotesque, and the deck is Deckprint's own: its rainbow (core/colour.ts), fanned as on the page, and
// the same colours after seven seeded riffles (core/riffle.ts).
import { chromium } from "playwright";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { freshDeck, riffle, seeded } from "../src/core/riffle.ts";
import { cardColour } from "../src/core/colour.ts";

// Inlined: a page set from a string can't load file:// fonts.
const font = readFileSync(fileURLToPath(new URL("../src/_bl/fonts/BricolageGrotesque-var.woff2", import.meta.url))).toString("base64");
const out = fileURLToPath(new URL("../public/og.png", import.meta.url));
const browserPath = process.env.PLAYTEST_BROWSER || "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser";

// The fan: 52 cards turned about a pivot below them, as on the page (ui/deck.ts, FAN = 110°).
const H = 128;
const W = H * (2 / 3);
const fan = freshDeck()
  .map((card, i) => {
    const a = -55 + (110 * i) / 51;
    return `<rect x="${-W / 2}" y="${-2 * H}" width="${W}" height="${H}" rx="${H * 0.08}" fill="${cardColour(card)}" stroke="#1c1733" stroke-width="3" transform="rotate(${a.toFixed(2)})"/>`;
  })
  .join("");

// The strip after seven riffles.
const rng = seeded(1992);
let deck = freshDeck();
for (let k = 0; k < 7; k++) deck = riffle(deck, rng).deck;
const strip = (order: number[]) => order.map((card, i) => `<rect x="${(i * 520) / 52}" width="${520 / 52 + 0.5}" height="44" fill="${cardColour(card)}"/>`).join("");

const html = `<!doctype html><html><head><style>
@font-face { font-family: B; src: url("data:font/woff2;base64,${font}") format("woff2"); font-weight: 500 800; }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; background: #1c1733; color: #f2eefb; font-family: system-ui, sans-serif; display: grid; grid-template-columns: 560px 1fr; padding: 72px; gap: 40px; overflow: hidden; }
.brand { display: flex; align-items: center; gap: 14px; font: 600 30px B; letter-spacing: 0.01em; }
h1 { font: 640 68px/1.04 B; letter-spacing: -0.02em; margin-top: 44px; }
p { color: #b3aacd; font-size: 28px; line-height: 1.35; margin-top: 26px; max-width: 500px; }
.label { font: 500 18px system-ui, sans-serif; fill: #b3aacd; }
</style></head><body>
<div>
  <div class="brand"><svg width="44" height="44" viewBox="0 0 32 32"><rect x="10" y="5" width="12" height="18" rx="2.5" transform="rotate(-17 16 28)" fill="none" stroke="#f2eefb" stroke-width="2.6"/><rect x="10" y="5" width="12" height="18" rx="2.5" transform="rotate(17 16 28)" fill="none" stroke="#ffb38a" stroke-width="2.6"/></svg>Deckprint</div>
  <h1>Riffle it into an order no one has ever held.</h1>
  <p>Seven riffles, and 52 cards are in an order that has almost certainly never existed before.</p>
</div>
<svg width="520" height="486" viewBox="0 0 520 486">
  <g transform="translate(260 360)">${fan}</g>
  <text class="label" x="0" y="392">After seven riffles</text>
  <g transform="translate(0 410)"><clipPath id="c"><rect width="520" height="44" rx="10"/></clipPath><g clip-path="url(#c)">${strip(deck)}</g></g>
</svg>
</body></html>`;

const browser = await chromium.launch(existsSync(browserPath) ? { executablePath: browserPath } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: out });
await browser.close();
console.log(`wrote ${out}`);

# Deckprint

**Shuffle a deck with your finger and watch it become an order no one has ever held.** It will be at **[deckprint.brightloopapps.com](https://deckprint.brightloopapps.com)** once it launches.

![Deckprint: a fanned deck of 52 cards in rainbow order, and the same colours scattered after seven riffles](public/og.png)

A deck of 52 cards lies fanned out, coloured as a smooth rainbow by where each card starts. Swipe it, click it or press Space, and it riffles: the deck splits in two and the halves fall back together. The rainbow breaks into a few long runs, then into more, and after seven riffles the colour strip looks like static. By then the deck is in an order that has almost certainly never existed before: there are 52! ≈ 8×10⁶⁷ of them.

## Why it exists

Everyone has heard that seven shuffles make a deck random, and that a shuffled deck is probably unique. Deckprint lets you do the shuffles yourself and watch both happen. The page counts your riffles, the deck's rising sequences, and how far the deck still is from random, from the table in Bayer and Diaconis's 1992 paper, ["Trailing the dovetail shuffle to its lair"](https://www.stat.berkeley.edu/~aldous/157/Papers/bayer_diaconis.pdf).

## How it works

| Part | What it does |
|---|---|
| `src/core/riffle.ts` | The **Gilbert–Shannon–Reeds riffle**: cut the deck by Binomial(52, ½), then drop cards from each half with probability proportional to the cards it has left. Also counts **rising sequences**, the runs of cards still in their first order. |
| `src/core/randomness.ts` | The **total variation distance** from random after k riffles: Bayer and Diaconis's table for k = 1…10, and their exact formula past that. The tests work the formula out with BigInt and check it against the table. |
| `src/core/words.ts` | The one plain line under the Riffle button ("Riffles: 1. Still very ordered."). |
| `src/core/gesture.ts` | A tap riffles when it lifts; a swipe riffles as soon as it has moved 18 px. The deck takes every touch itself, so a swipe never scrolls the page. |
| `src/ui/deck.ts` | Draws the 52 cards in CSS and plays each riffle as a split and an interleave, one Web Animation per card. Under reduced motion the cards just move. |
| `src/core/likes.ts` | The like heart, from the lab hub's like counts. Hidden until the count loads. |
| `src/analytics*.ts` | Counts page views, a first riffle and a deck riffled seven times through the lab's shared analytics script, with no cookies. The [privacy note](https://lab.brightloopapps.com/privacy) lists what's counted. |

The riffle uses the browser's own random numbers (`crypto.getRandomValues`). Nothing about the deck leaves the page.

## Run it

```sh
npm ci
npm run dev                  # local dev server
npm test                     # type-checks the tests, then runs them with node --test
npm run build && npm run check   # build to dist/, then the design system's check
npm run og                   # redraws public/og.png, the share image
```

### Install scripts

npm runs no dependency's install script unless `allowScripts` in `package.json` allows it. The three packages here that have one are turned off there, because nothing needs them:

- **`esbuild`** (used by Vite and Wrangler) and **`workerd`** (used by Wrangler) get their program from an optional package for your system, such as `@esbuild/darwin-arm64`. Their scripts only make starting it a little faster, or download it if that package is missing, so don't install with `--omit=optional`.
- **`fsevents`** (file watching on a Mac, used by Vite and Wrangler) comes already built.

### Playtest

`tests/playtest.ts` riffles the deck in a real browser against a running build, at phone and laptop sizes in light and dark, and saves screenshots to `playtest-out/`. It checks that the first swipe, click or Space riffles at once, that swiping the deck doesn't scroll the page, that reduced motion is respected and that playing stores nothing. The like API and the analytics service are stood in for, never the live ones. It uses Brave by default; set `PLAYTEST_BROWSER` to another Chromium-based browser's executable.

```sh
npm run build && npx vite preview --port 4173 --strictPort   # in one terminal
node tests/playtest.ts http://localhost:4173                 # in another
```

## Tech

- **TypeScript and Vite**: the page, with no framework and no runtime dependencies. Node runs the scripts and tests directly.
- **Playwright**: the playtest and the share image.
- **Cloudflare Workers** (static assets): hosting. There is no server code.

On 24 Dec 2026 the page's script was 4.6 KB gzipped.

## Status

The first slice: the deck, the riffle and the readout. A link that holds your deck's exact order, so a friend can open the same deck, comes next. MIT licence. See [`LICENSE`](LICENSE).

Made by [Erik Pahor](https://github.com/MuteMuty) at [BrightLoop Lab](https://lab.brightloopapps.com).

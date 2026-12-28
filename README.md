# Deckprint

**Shuffle a deck with your finger and watch it become an order no one has ever held.** Play it at **[deckprint.brightloopapps.com](https://deckprint.brightloopapps.com)**.

![Deckprint: a fanned deck of 52 cards in rainbow order, and the same colours scattered after seven riffles](public/og.png)

A deck of 52 cards lies fanned out, coloured as a smooth rainbow by where each card starts. Swipe it, click it or press Space, and it riffles: the deck splits in two and the halves fall back together, with a soft click as each card lands. The rainbow breaks into a few long runs, then into more, and after seven riffles the colour strip looks like static. By then the deck is in an order that has almost certainly never existed before: there are 52! ≈ 8×10⁶⁷ of them.

The address always holds your deck. Share it, and whoever opens the link sees that exact deck, its riffle count and its rising sequences, and can riffle it on or start their own. Where the browser has a share sheet, the link goes with a picture of the deck's colour strip; otherwise the link is copied and the picture is there to download.

## Why it exists

Everyone has heard that seven shuffles make a deck random, and that a shuffled deck is probably unique. Deckprint lets you do the shuffles yourself and watch both happen. The page counts your riffles, the deck's rising sequences, and how far the deck still is from random, from the table in Bayer and Diaconis's 1992 paper, ["Trailing the dovetail shuffle to its lair"](https://www.stat.berkeley.edu/~aldous/157/Papers/bayer_diaconis.pdf).

## How it works

| Part | What it does |
|---|---|
| `src/core/riffle.ts` | The **Gilbert–Shannon–Reeds riffle**: cut the deck by Binomial(52, ½), then drop cards from each half with probability proportional to the cards it has left. Also counts **rising sequences**, the runs of cards still in their first order. |
| `src/core/randomness.ts` | The **total variation distance** from random after k riffles: Bayer and Diaconis's table for k = 1…10, and their exact formula past that. The tests work the formula out with BigInt and check it against the table. |
| `src/core/words.ts` | The one plain line under the Riffle button ("Riffles: 1. Still very ordered."), the line for a deck from a link ("Someone shuffled this deck 7 times."), and the words that go with a shared deck. What they say goes by the deck's **own order**: a link can carry any riffle count, so a deck claiming seven or more riffles is only called new if it has at least 17 rising sequences, more than four riffles can make. A deck really riffled seven times has fewer about twice in 100,000. The share picture's heading and the seven-riffle usage event go by the same judged count. |
| `src/core/link.ts` | **Your deck in a link.** The order as a Lehmer code: one number below 52!, written in 38 URL-safe characters, after the riffle count (`#7.Kd3…`). It lives in the address's fragment, which browsers never send to a server. Anything that isn't a deck (wrong length, a stray character, a number past 52!, or more rising sequences than its riffles could make) reads as no deck, and the page quietly starts a new one and clears the address, on a fresh load or when it's typed into an open tab. The tests round-trip 10,000 random orders. |
| `src/core/share.ts` | **Share:** the share sheet gets the link, a line and the picture, if it takes files; without one, or if it refuses, the link is copied. Closing the sheet is no failure, and a second tap while the sheet is open is ignored. |
| `src/core/picture.ts`, `src/ui/picture.ts` | The share picture, 1200 × 630, drawn on a canvas on the visitor's device: the riffle count, the strip in the deck's order and the address, in the theme's colours. |
| `src/core/gesture.ts` | A tap riffles when it lifts; a swipe riffles as soon as it has moved 18 px. The deck takes every touch itself, so a swipe never scrolls the page. |
| `src/ui/deck.ts` | Draws the 52 cards in CSS and plays each riffle as a split and an interleave, one Web Animation per card. Under reduced motion the cards just move. A deck from a link is laid out as it is, with no motion. |
| `src/core/sound.ts`, `src/ui/sound.ts` | **The riffle's sound**, made in Web Audio from noise, with no recordings: one soft click per card as it lands, on the same clock as the animation. Nothing plays until the visitor's first press, tap or key; under reduced motion a riffle makes one short sound instead. Mute sits beside Riffle and lasts for the page load: nothing is stored. |
| `src/core/likes.ts` | The like heart, from the lab hub's like counts. Hidden until the count loads. |
| `src/analytics*.ts` | Counts page views, a first riffle, a deck riffled seven times and how a deck was shared (share sheet, copied link or downloaded picture) through the lab's shared analytics script, with no cookies. The [privacy note](https://lab.brightloopapps.com/privacy) lists what's counted. |

The riffle uses the browser's own random numbers (`crypto.getRandomValues`). The deck goes nowhere but the address's fragment and the links and pictures you choose to send: nothing is uploaded, and the analytics script drops the fragment from the address it counts.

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

`tests/playtest.ts` riffles the deck in a real browser against a running build, at phone and laptop sizes in light and dark, and saves screenshots to `playtest-out/`. It checks that the first swipe, click or Space riffles at once, that swiping the deck doesn't scroll the page, that reduced motion is respected and that playing stores nothing. It opens deck links (and broken ones, and tidy decks that claim seven riffles or more), reloads them and riffles them on, and shares a deck both ways: to a stand-in share sheet (also tapped twice while it stays open), and by a copied link and a downloaded picture, reading each picture's strip back against the deck. It watches the page's Web Audio for the riffle's clicks, their timing, Mute and reduced motion, runs once at 320 px wide, and checks that the 404 page fills the window with its footer at the bottom. The like API, the analytics service, the share sheet and the clipboard are stood in for, never the real ones. It uses Brave by default; set `PLAYTEST_BROWSER` to another Chromium-based browser's executable.

```sh
npm run build && npx vite preview --port 4173 --strictPort   # in one terminal
node tests/playtest.ts http://localhost:4173                 # in another
```

## Tech

- **TypeScript and Vite**: the page, with no framework and no runtime dependencies. Node runs the scripts and tests directly.
- **Playwright**: the playtest and the share image.
- **Cloudflare Workers** (static assets): hosting. There is no server code.

On 25 Dec 2026 the page's script was 7.9 KB gzipped.

## Status

The third slice: the deck, the riffle and the readout, your deck in a link, a "check my deck" view for a deck someone sent, sharing it with a picture of its strip, and now the riffle's sound and a page that holds up on small phones. An overhand-shuffle mode may come next. MIT licence. See [`LICENSE`](LICENSE).

Made by [Erik Pahor](https://github.com/MuteMuty) at [BrightLoop Lab](https://lab.brightloopapps.com).

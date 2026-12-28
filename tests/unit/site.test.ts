// The site: live at its own subdomain (and still on workers.dev), the 404 page for unknown addresses, crawler
// files, share tags for the launch address, the shared chrome, the design system's parts and the
// source of the randomness figure on the page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { SOURCE_URL } from "../../src/core/randomness.ts";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const URL_ = "https://deckprint.brightloopapps.com/";

test("wrangler: static files from dist, on the launch subdomain as its one route and still on workers.dev", () => {
  const w = read("wrangler.jsonc");
  assert.match(w, /"name": "deckprint"/);
  assert.match(w, /"workers_dev": true/);
  assert.match(w, /"directory": "\.\/dist"/);
  assert.match(w, /"routes": \[\{ "pattern": "deckprint\.brightloopapps\.com", "custom_domain": true \}\]/);
  assert.equal(w.match(/"pattern"/g)?.length, 1, "one route");
  assert.doesNotMatch(w, /"route"\s*:/, "a second, single route");
  assert.match(w, /"not_found_handling":\s*"404-page"/);
});

test("lab.json names the worker, its commands and the smoke path", () => {
  const lab = JSON.parse(read("lab.json"));
  assert.equal(lab.name, "deckprint");
  assert.equal(lab.worker, "deckprint");
  assert.equal(lab.url, "https://deckprint.brightloopapps.com");
  assert.equal(lab.commands.deploy, "npm run check && npx wrangler deploy");
  for (const k of ["install", "test", "build", "serve", "playtest"]) assert.ok(lab.commands[k], k);
  assert.deepEqual(lab.smoke, ["/"]);
});

test("the design system: lab-project in the Lab theme, its check in package.json", () => {
  const bl = JSON.parse(read("bl.config.json"));
  assert.deepEqual(bl, { siteType: "lab-project", theme: "lab", publicDir: "dist", blDir: "src/_bl", cssGlobs: ["src/**/*.css"], siteOrigin: "https://deckprint.brightloopapps.com", allowOrigins: [] });
  assert.equal(JSON.parse(read("package.json")).scripts.check, "node src/_bl/tools/check.mjs");
  assert.match(read(".gitattributes"), /^src\/_bl\/\*\* linguist-vendored$/m);
  const main = read("src/main.ts");
  assert.ok(main.indexOf('import "./_bl/bl.css"') < main.indexOf('import "./_bl/theme.css"'));
  assert.ok(main.indexOf('import "./_bl/theme.css"') < main.indexOf('import "./style.css"'));
});

test("TypeScript throughout: no JavaScript of Deckprint's own outside the vendored design system", () => {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(new URL(`../../${dir}`, import.meta.url))) {
      const path = `${dir}/${name}`;
      if (statSync(new URL(`../../${path}`, import.meta.url)).isDirectory()) {
        if (path !== "src/_bl") walk(path);
      } else if (/\.(c|m)?js$/.test(name)) found.push(path);
    }
  };
  for (const dir of ["src", "tests", "scripts"]) walk(dir);
  assert.deepEqual(found, []);
});

test("share tags for the launch address, and a 1200 x 630 PNG", () => {
  const page = read("index.html");
  assert.match(page, new RegExp(`<link rel="canonical" href="${URL_}" />`));
  assert.match(page, new RegExp(`<meta property="og:url" content="${URL_}" />`));
  assert.match(page, /<meta property="og:title" content="Deckprint" \/>/);
  assert.match(page, /<meta property="og:description" content="[^"]+" \/>/);
  assert.match(page, /<meta property="og:type" content="website" \/>/);
  assert.match(page, new RegExp(`<meta property="og:image" content="${URL_}og.png" />`));
  assert.match(page, /<meta name="twitter:card" content="summary_large_image" \/>/);
  const png = readFileSync(new URL("../../public/og.png", import.meta.url));
  assert.equal(png.toString("latin1", 1, 4), "PNG");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
});

test("the shared chrome: nav back to the Lab with Deckprint's own mark, the footer's credit and Privacy", () => {
  for (const file of ["index.html", "404.html"]) {
    const page = read(file);
    assert.match(page, /class="bl-nav bl-nav--flow/, file);
    assert.match(page, /aria-label="Deckprint home"/, file);
    assert.match(page, /<li class="bl-nav__back"><a href="https:\/\/lab\.brightloopapps\.com\/">BrightLoop Lab<\/a><\/li>/, file);
    assert.match(page, /class="bl-footer/, file);
    assert.match(page, /Made by <a href="https:\/\/github\.com\/MuteMuty">Erik Pahor<\/a> at <a href="https:\/\/lab\.brightloopapps\.com\/">BrightLoop Lab<\/a>/, file);
    assert.match(page, /<a href="https:\/\/lab\.brightloopapps\.com\/privacy">Privacy<\/a>/, file);
    assert.doesNotMatch(page, /bl-nav__ring|bl-nav__loop/, `${file} uses its own mark`);
  }
  assert.match(read("404.html"), /<meta name="robots" content="noindex" \/>/);
});

test("the controls are design-system parts: Riffle the bl-toy-button, Share the readout's one bl-button, the rest bl-links", () => {
  const page = read("index.html");
  assert.match(page, /<button id="riffle" class="bl-toy-button[^"]*" type="button">Riffle<\/button>/);
  assert.match(page, /<button id="reset" class="bl-link[^"]*" type="button">New deck<\/button>/);
  assert.match(page, /<button id="own" class="bl-link[^"]*" type="button"[^>]*>Start your own deck<\/button>/);
  assert.match(page, /<button id="share" class="bl-button[^"]*" type="button"[^>]*>Share this deck<\/button>/);
  assert.match(page, /<a id="download" class="bl-link[^"]*"[^>]*>Download the picture<\/a>/);
  assert.match(page, /<p id="share-note" class="bl-message[^"]*" role="status"/);
  // Mute: a bl-link toggle in the controls row beside Riffle, off to start with.
  const controls = page.slice(page.indexOf('<div class="controls">'), page.indexOf("</div>", page.indexOf('<div class="controls">')));
  assert.match(controls, /id="riffle"/);
  assert.match(controls, /<button id="mute" class="bl-link[^"]*" type="button" aria-pressed="false">/);
  assert.equal(page.match(/bl-toy-button"|bl-toy-button /g)?.length, 1, "one toy button");
  assert.equal(page.match(/class="bl-button/g)?.length, 1, "one bl-button");
  const readout = page.slice(page.indexOf('<section class="readout"'), page.indexOf("</section>", page.indexOf('<section class="readout"')));
  assert.match(readout, /id="share"/, "Share sits in the readout, away from the Riffle button");
  // Every hover rule of Deckprint's own is for pointers that hover.
  const css = read("src/style.css").replace(/@media \(hover: hover\) \{(?:[^{}]*\{[^}]*\})*\s*\}/g, "");
  assert.doesNotMatch(css, /:hover/, "a :hover outside @media (hover: hover)");
});

test("the page links the source of its randomness figure, and the deck never scrolls the page", () => {
  const page = read("index.html");
  assert.ok(page.includes(`href="${SOURCE_URL}"`));
  assert.match(page, /Bayer &amp; Diaconis/);
  assert.match(read("src/style.css"), /\.table \{[^}]*touch-action: none;/s);
});

test("robots.txt points at the sitemap, which lists the page", () => {
  assert.equal(read("public/robots.txt"), "User-agent: *\nAllow: /\nSitemap: https://deckprint.brightloopapps.com/sitemap.xml\n");
  assert.match(read("public/sitemap.xml"), /<loc>https:\/\/deckprint\.brightloopapps\.com\/<\/loc>/);
});

test("the riffle's sound is made in Web Audio, from no files, and mute is never stored", () => {
  const sound = read("src/ui/sound.ts");
  assert.match(sound, /createBufferSource|createOscillator/);
  assert.doesNotMatch(sound, /fetch\(|decodeAudioData|new Audio\(|\.(mp3|wav|ogg|m4a|aac|flac)\b/i, "the sound comes from a file");
  for (const file of ["src/ui/sound.ts", "src/core/sound.ts"]) assert.doesNotMatch(read(file), /Storage|cookie/, file);
  const main = read("src/main.ts");
  const muteCode = main.slice(main.indexOf("const sound = new RiffleSound"), main.indexOf("riffleBtn.addEventListener"));
  assert.doesNotMatch(muteCode, /Storage|cookie/, "mute is remembered somewhere");
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(new URL(`../../${dir}`, import.meta.url))) {
      const path = `${dir}/${name}`;
      if (statSync(new URL(`../../${path}`, import.meta.url)).isDirectory()) walk(path);
      else files.push(path);
    }
  };
  walk("public");
  assert.deepEqual(files.filter((f) => /\.(mp3|wav|ogg|m4a|aac|flac|webm)$/i.test(f)), [], "an audio file");
});

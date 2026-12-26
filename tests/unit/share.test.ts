// Sharing a deck (src/core/share.ts): the share sheet with the link and the picture where the browser
// has one, otherwise the link copied, and the bands of the picture's strip (src/core/picture.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyMessage, oneAtATime, shareDeck, type ShareHost } from "../../src/core/share.ts";
import { PICTURE, bandEdges } from "../../src/core/picture.ts";

const what = { url: "https://deckprint.brightloopapps.com/#7.AAAA", title: "Deckprint", text: "I riffled this deck 7 times.", file: { name: "deckprint.png" } as unknown as File };

function host(parts: Partial<Record<"share" | "canShare" | "copy", "ok" | "abort" | "fail" | "no">>) {
  const calls: { shared: ShareData[]; copied: string[]; asked: ShareData[] } = { shared: [], copied: [], asked: [] };
  const h: ShareHost = {};
  const err = (name: string) => Object.assign(new Error(name), { name });
  if (parts.share)
    h.share = async (data) => {
      calls.shared.push(data);
      if (parts.share === "abort") throw err("AbortError");
      if (parts.share === "fail") throw err("NotAllowedError");
    };
  if (parts.canShare)
    h.canShare = (data) => {
      calls.asked.push(data);
      return parts.canShare === "ok";
    };
  if (parts.copy)
    h.copy = async (text) => {
      calls.copied.push(text);
      if (parts.copy === "fail") throw err("NotAllowedError");
    };
  return { h, calls };
}

test("with the share sheet and files allowed: the link, the words and the picture, nothing copied", async () => {
  const { h, calls } = host({ share: "ok", canShare: "ok", copy: "ok" });
  assert.deepEqual(await shareDeck(h, what), { method: "share", picture: true });
  assert.deepEqual(calls.shared, [{ url: what.url, title: what.title, text: what.text, files: [what.file] }]);
  assert.deepEqual(calls.asked, [{ files: [what.file] }]);
  assert.deepEqual(calls.copied, []);
});

test("a share sheet that takes no files gets the link and the words alone", async () => {
  for (const canShare of ["no", undefined] as const) {
    const { h, calls } = host({ share: "ok", canShare, copy: "ok" });
    assert.deepEqual(await shareDeck(h, what), { method: "share", picture: false });
    assert.deepEqual(calls.shared, [{ url: what.url, title: what.title, text: what.text }]);
  }
});

test("closing the share sheet is no failure: nothing is copied and nothing said", async () => {
  const { h, calls } = host({ share: "abort", canShare: "ok", copy: "ok" });
  assert.deepEqual(await shareDeck(h, what), { method: "cancelled" });
  assert.deepEqual(calls.copied, []);
});

test("a share sheet that refuses falls back to copying the link", async () => {
  const { h, calls } = host({ share: "fail", canShare: "ok", copy: "ok" });
  assert.deepEqual(await shareDeck(h, what), { method: "copy", copied: true });
  assert.deepEqual(calls.copied, [what.url]);
});

test("with no share sheet the link is copied, and a refused copy says so", async () => {
  const ok = host({ copy: "ok" });
  assert.deepEqual(await shareDeck(ok.h, what), { method: "copy", copied: true });
  assert.deepEqual(ok.calls.copied, [what.url]);
  assert.deepEqual(await shareDeck(host({ copy: "fail" }).h, what), { method: "copy", copied: false });
  assert.deepEqual(await shareDeck(host({}).h, what), { method: "copy", copied: false });
});

test("what the page says after copying", () => {
  assert.equal(copyMessage(true), "Link copied. Whoever opens it sees this exact deck.");
  assert.equal(copyMessage(false), "Couldn't copy the link. The address bar holds this deck: copy it from there.");
});

test("the picture: a share card's size, the strip across it inside the margins", () => {
  assert.deepEqual([PICTURE.width, PICTURE.height], [1200, 630]);
  const s = PICTURE.strip;
  assert.ok(s.x >= 48 && s.x + s.w <= PICTURE.width - 48, "the strip keeps its margins");
  assert.ok(s.y > 150 && s.y + s.h < PICTURE.height - 100, "room for the heading above and the address below");
  assert.equal(s.x, PICTURE.width - (s.x + s.w), "the strip is centred");
});

test("the strip's 52 bands meet edge to edge on whole pixels, none more than a pixel wider than another", () => {
  const edges = bandEdges(52, PICTURE.strip.x, PICTURE.strip.w);
  assert.equal(edges.length, 53);
  assert.equal(edges[0], PICTURE.strip.x);
  assert.equal(edges[52], PICTURE.strip.x + PICTURE.strip.w);
  const widths = edges.slice(1).map((e, i) => e - edges[i]!);
  for (const e of edges) assert.ok(Number.isInteger(e));
  assert.ok(Math.max(...widths) - Math.min(...widths) <= 1, `band widths ${Math.min(...widths)} to ${Math.max(...widths)}`);
  assert.deepEqual(bandEdges(4, 10, 8), [10, 12, 14, 16, 18]);
});

test("Share tapped twice quickly: the share sheet opens once and nothing falls back to copying", async () => {
  // A share sheet that stays open for a while, and refuses a second call while it's open, as browsers do.
  const shared: ShareData[] = [];
  const copied: string[] = [];
  let open = false;
  const h: ShareHost = {
    share: async (data) => {
      if (open) throw Object.assign(new Error("busy"), { name: "InvalidStateError" });
      open = true;
      shared.push(data);
      await new Promise((r) => setTimeout(r, 40));
      open = false;
    },
    canShare: () => true,
    copy: async (text) => void copied.push(text),
  };
  const busy: boolean[] = [];
  const share = oneAtATime(() => shareDeck(h, what), (b) => busy.push(b));
  const [first, second] = await Promise.all([share(), share()]);
  assert.deepEqual(first, { method: "share", picture: true });
  assert.equal(second, null, "the second tap is ignored while the first share is in flight");
  assert.equal(shared.length, 1);
  assert.deepEqual(copied, []);
  assert.deepEqual(busy, [true, false], "busy while the share sheet is open, then free");
  // Once it's done, Share works again.
  assert.deepEqual(await share(), { method: "share", picture: true });
  assert.equal(shared.length, 2);
});

test("oneAtATime frees itself after a failure too", async () => {
  let calls = 0;
  const run = oneAtATime(async () => {
    calls++;
    throw new Error("no");
  });
  await assert.rejects(run());
  await assert.rejects(run());
  assert.equal(calls, 2);
});

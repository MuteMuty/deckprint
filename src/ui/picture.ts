// The share picture, drawn on a canvas right here: the riffle count, the deck's strip in its order, top
// card on the left, and the page's address. Layout in core/picture.ts. The page's colours and faces come
// from the theme's tokens as the page has them now (light or dark); the cards keep their own rainbow.
import { PICTURE, bandEdges } from "../core/picture.ts";
import { cardColour } from "../core/colour.ts";
import { risingSequences } from "../core/riffle.ts";
import { imageTitle } from "../core/words.ts";

export const ADDRESS = "deckprint.brightloopapps.com";

/** Ask for the heading's face early, so the first picture isn't drawn in a fallback. */
export function loadPictureFont(): void {
  const face = getComputedStyle(document.documentElement).getPropertyValue("--font-display").trim();
  void document.fonts?.load(`600 76px ${face}`).catch(() => {});
}

export function drawPicture(deck: readonly number[], riffles: number): HTMLCanvasElement {
  const { width, height, pad, strip, titleY, addressY } = PICTURE;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d")!;
  const css = getComputedStyle(document.documentElement);
  const token = (name: string) => css.getPropertyValue(name).trim();

  g.fillStyle = token("--c-paper");
  g.fillRect(0, 0, width, height);

  g.fillStyle = token("--c-ink");
  g.font = `600 76px ${token("--font-display")}`;
  g.fillText(imageTitle(riffles), pad, titleY);

  // The strip: one band per card, inside a rounded edge with the page's hairline.
  const round = (path: CanvasRenderingContext2D) => {
    path.beginPath();
    if (path.roundRect) path.roundRect(strip.x, strip.y, strip.w, strip.h, strip.r);
    else path.rect(strip.x, strip.y, strip.w, strip.h);
  };
  g.save();
  round(g);
  g.clip();
  const edges = bandEdges(deck.length, strip.x, strip.w);
  deck.forEach((card, i) => {
    g.fillStyle = cardColour(card, deck.length);
    g.fillRect(edges[i]!, strip.y, edges[i + 1]! - edges[i]!, strip.h);
  });
  g.restore();
  g.strokeStyle = token("--c-rule");
  g.lineWidth = 2;
  round(g);
  g.stroke();

  g.fillStyle = token("--c-ink-2");
  g.font = `500 30px ${token("--font-body")}`;
  g.fillText(ADDRESS, pad, addressY);
  const rising = risingSequences(deck);
  const runs = `${rising} rising ${rising === 1 ? "sequence" : "sequences"}`;
  g.fillText(runs, width - pad - g.measureText(runs).width, addressY);
  return canvas;
}

/** The picture as a PNG file, made at once (no waiting), so a share sheet still counts as the visitor's tap. */
export function pictureFile(deck: readonly number[], riffles: number): File {
  const url = drawPicture(deck, riffles).toDataURL("image/png");
  const bytes = Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  return new File([bytes], `deckprint-${riffles}-${riffles === 1 ? "riffle" : "riffles"}.png`, { type: "image/png" });
}

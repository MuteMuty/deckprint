// The share picture's layout: a 1200 x 630 card (the size link previews use) with the riffle count at the
// top, the deck's strip across the middle and the page's address at the foot. ui/picture.ts draws it.

export const PICTURE = {
  width: 1200,
  height: 630,
  /** The margin, left and right, and above the heading. */
  pad: 72,
  strip: { x: 72, y: 228, w: 1056, h: 176, r: 18 },
  /** Baselines of the heading and of the address. */
  titleY: 150,
  addressY: 520,
} as const;

/** The x of every band's edge: n bands across w pixels from x, on whole pixels so neighbours meet with no seam. */
export const bandEdges = (n: number, x: number, w: number): number[] => Array.from({ length: n + 1 }, (_, i) => x + Math.round((w * i) / n));

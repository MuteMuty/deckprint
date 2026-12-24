// A press on the deck: a tap or click riffles when it lifts; a swipe riffles the moment it has moved
// SWIPE_PX, so a finger dragged across the deck shuffles it straight away. One press, one riffle.
// The page feeds it pointer events (main.ts); kept free of the DOM so it can be tested in Node.

export const SWIPE_PX = 18;

export class Gesture {
  private id: number | null = null;
  private x = 0;
  private y = 0;
  private done = false;
  private readonly onRiffle: () => void;

  constructor(onRiffle: () => void) {
    this.onRiffle = onRiffle;
  }

  down(id: number, x: number, y: number): void {
    if (this.id !== null) return;
    this.id = id;
    this.x = x;
    this.y = y;
    this.done = false;
  }

  move(id: number, x: number, y: number): void {
    if (id !== this.id || this.done) return;
    if (Math.hypot(x - this.x, y - this.y) >= SWIPE_PX) {
      this.done = true;
      this.onRiffle();
    }
  }

  up(id: number): void {
    if (id !== this.id) return;
    this.id = null;
    if (!this.done) this.onRiffle();
  }

  cancel(id: number): void {
    if (id === this.id) this.id = null;
  }
}

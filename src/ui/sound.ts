// The riffle's sound, made in Web Audio: no recordings. Each click is a few milliseconds of noise through
// a band-pass filter, like a card's edge snapping onto the pile; under reduced motion, one short brush
// instead. What plays and when comes from core/sound.ts, on the deck's own clock.
//
// Browsers play nothing until the visitor has pressed, tapped or typed on the page: the audio starts at
// that first gesture (unlock), and not before. Mute lasts for this page load only: nothing is stored.
import { riffleSounds, type Sound } from "../core/sound.ts";

type AudioCtor = typeof AudioContext;

export class RiffleSound {
  muted = false;
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private out: GainNode | null = null;
  private playing: AudioScheduledSourceNode[] = [];

  /** The visitor's gesture: make the audio (once) and wake it. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor: AudioCtor | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
      } catch {
        return;
      }
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.5;
      this.out.connect(this.ctx.destination);
      // A quarter second of white noise, made here, that every click takes a slice of.
      const len = Math.floor(this.ctx.sampleRate / 4);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
  }

  get unlocked(): boolean {
    return this.ctx !== null;
  }

  /** One riffle of n cards. A riffle still sounding is cut off first, as its animation is. */
  riffle(n: number, reduced: boolean): void {
    this.stop();
    const plan = riffleSounds({ unlocked: this.ctx !== null && this.ctx.state !== "closed", muted: this.muted, reduced }, n);
    if (!plan.length || !this.ctx) return;
    const t0 = this.ctx.currentTime + 0.01;
    for (const s of plan) this.play(s, t0 + s.at / 1000);
  }

  /** Silence now: a muted page, or a riffle cut short. */
  stop(): void {
    for (const src of this.playing) {
      try {
        src.stop();
      } catch {}
    }
    this.playing = [];
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.stop();
  }

  private play(s: Sound, at: number): void {
    const ctx = this.ctx!;
    const brush = s.kind === "brush";
    const len = brush ? 0.16 : 0.03;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    // Every card a little different, so the run sounds like paper, not a metronome.
    const pitch = brush ? 2600 : 2400 + Math.random() * 2200;
    filter.frequency.setValueAtTime(pitch, at);
    if (brush) filter.frequency.exponentialRampToValueAtTime(1100, at + len);
    filter.Q.value = brush ? 0.8 : 1.4;
    const env = ctx.createGain();
    const peak = brush ? 0.35 : 0.22 + Math.random() * 0.12;
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(peak, at + (brush ? 0.02 : 0.0015));
    env.gain.exponentialRampToValueAtTime(0.0001, at + len);
    src.connect(filter).connect(env).connect(this.out!);
    const offset = Math.random() * (this.noise!.duration - len);
    src.start(at, offset, len);
    src.addEventListener("ended", () => {
      const i = this.playing.indexOf(src);
      if (i >= 0) this.playing.splice(i, 1);
      src.disconnect();
      filter.disconnect();
      env.disconnect();
    });
    this.playing.push(src);
  }
}

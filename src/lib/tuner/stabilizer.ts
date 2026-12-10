// Steadies raw pitch readings for the tuner: a 1-D Kalman filter on cents, a gate that ignores
// one-off wild readings (octave slips, pick noise), and a delay before switching strings.
import { Reading, freqToMidi, midiName, midiToFreq } from './pitch';

export interface TrackerOptions {
  /** How fast the true pitch may drift between frames (cents², per frame) — turning the peg. */
  processNoise: number;
  /** How noisy one raw reading is (cents²). */
  measurementNoise: number;
  /** A reading this far (cents) from the estimate is held back until it repeats. */
  jumpCents: number;
  /** Frames a jump or a new string must persist before it is believed. */
  confirmFrames: number;
  /** Silent frames before the display clears. */
  silenceFrames: number;
}

export const DEFAULT_TRACKER: TrackerOptions = {
  processNoise: 1,
  measurementNoise: 36,
  jumpCents: 60,
  confirmFrames: 4,
  silenceFrames: 40,
};

export class PitchTracker {
  private string: number | null = null;
  private x = 0; // estimated cents from the target string
  private p = 0; // estimate variance
  private candidate: { string: number; cents: number; count: number } | null = null;
  private silent = 0;
  private opts: TrackerOptions;

  constructor(opts: Partial<TrackerOptions> = {}) {
    this.opts = { ...DEFAULT_TRACKER, ...opts };
  }

  reset(): void {
    this.string = null;
    this.candidate = null;
    this.silent = 0;
  }

  /** Feed one frame (null = no clear pitch). Returns the steady reading, or null when quiet. */
  update(freq: number | null, tuning: number[], lock: number | null): Reading | null {
    const o = this.opts;
    if (freq === null) {
      if (++this.silent >= o.silenceFrames) this.reset();
      return this.current(tuning);
    }
    this.silent = 0;

    const midi = freqToMidi(freq);
    const nearest = lock ?? nearestString(midi, tuning);
    const cents = (midi - tuning[nearest]) * 100;

    if (this.string === null) {
      this.start(nearest, cents);
      return this.current(tuning);
    }

    const sameString = nearest === this.string;
    const jump = !sameString || Math.abs(cents - this.x) > o.jumpCents;
    if (jump) {
      // Believe a new string or a big jump only once it repeats.
      const c = this.candidate;
      const agrees = c && c.string === nearest && Math.abs(c.cents - cents) <= o.jumpCents;
      this.candidate = agrees ? { string: nearest, cents, count: c!.count + 1 } : { string: nearest, cents, count: 1 };
      if (this.candidate.count >= o.confirmFrames) this.start(nearest, cents);
      return this.current(tuning);
    }
    this.candidate = null;

    // Kalman predict + update.
    this.p += o.processNoise;
    const k = this.p / (this.p + o.measurementNoise);
    this.x += k * (cents - this.x);
    this.p *= 1 - k;
    return this.current(tuning);
  }

  private start(string: number, cents: number) {
    this.string = string;
    this.x = cents;
    this.p = this.opts.measurementNoise;
    this.candidate = null;
  }

  private current(tuning: number[]): Reading | null {
    if (this.string === null) return null;
    const midi = tuning[this.string] + this.x / 100;
    return { freq: midiToFreq(midi), note: midiName(midi), string: this.string, cents: Math.round(this.x) };
  }
}

function nearestString(midi: number, tuning: number[]): number {
  let best = 0;
  tuning.forEach((t, i) => { if (Math.abs(midi - t) < Math.abs(midi - tuning[best])) best = i; });
  return best;
}

export type Advice = { state: 'in' | 'low' | 'high'; text: string };

/**
 * What to do with the peg. "In tune" starts within ±4 cents and holds until ±7, so it doesn't
 * flicker on the edge.
 */
export function advise(cents: number, wasInTune: boolean): Advice {
  const a = Math.abs(cents);
  if (a <= 4 || (wasInTune && a <= 7)) return { state: 'in', text: 'In tune: leave the peg' };
  const amount = a > 30 ? 'more' : 'a little';
  return cents < 0
    ? { state: 'low', text: `Too low: tighten the peg ${amount}` }
    : { state: 'high', text: `Too high: loosen the peg ${amount}` };
}

/** In-tune window used by the instruments that are not tuned with pegs. */
function inTuneWindow(cents: number, wasInTune: boolean, tight: number, loose: number): boolean {
  const a = Math.abs(cents);
  return a <= tight || (wasInTune && a <= loose);
}

/** Piano: tuned with a lever on the pin, so say how far off the key is and which way to turn. */
export function advisePiano(cents: number, wasInTune: boolean): Advice {
  if (inTuneWindow(cents, wasInTune, 4, 7)) return { state: 'in', text: 'In tune: leave this key' };
  const a = Math.abs(cents);
  return cents < 0
    ? { state: 'low', text: `This key is ${a} cents flat: tighten the string a little with the tuning lever` }
    : { state: 'high', text: `This key is ${a} cents sharp: loosen the string a little with the tuning lever` };
}

/** Quena (and other breath instruments): the pitch moves with the breath and the angle of the flute. */
export function adviseQuena(cents: number, wasInTune: boolean): Advice {
  if (inTuneWindow(cents, wasInTune, 8, 12)) return { state: 'in', text: 'In tune: keep the same breath' };
  return cents < 0
    ? { state: 'low', text: 'A little low: blow a little stronger, or roll the quena away from you' }
    : { state: 'high', text: 'A little high: blow a little softer, or roll the quena toward you' };
}

/** Any instrument: just report how far the note is from the nearest note. */
export function adviseAny(cents: number, wasInTune: boolean): Advice {
  if (inTuneWindow(cents, wasInTune, 4, 7)) return { state: 'in', text: 'Right on the note' };
  const a = Math.abs(cents);
  return cents < 0
    ? { state: 'low', text: `${a} cents flat` }
    : { state: 'high', text: `${a} cents sharp` };
}

/** Piano keys below C2 have weak fundamentals; autocorrelation may name the wrong octave. */
export const isLowPianoKey = (midi: number) => midi < 36;

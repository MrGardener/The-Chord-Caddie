// A soft pad for the sing check: plays the current chord quietly so the singer has something to sing
// against. The audio context is only created from a tap.
import { Chord, parseChord } from './theory/chord';
import { chordNotes } from './voice';

const midiToFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/**
 * Midi notes of a chord in root position, the root between C3 and B3 and the other tones stacked above it
 * (so everything stays between C3 and C5), the root doubled an octave up. A slash bass goes below.
 */
export function chordVoicing(chord: Chord): number[] {
  const root = 48 + chord.root;
  const above = chordNotes({ ...chord, bass: undefined })
    .map((pc) => (pc - chord.root + 12) % 12)
    .filter((i) => i > 0)
    .sort((a, b) => a - b)
    .map((i) => root + i);
  const notes = [root, ...above, root + 12];
  if (chord.bass !== undefined && chord.bass !== chord.root) notes.unshift(36 + chord.bass);
  return notes;
}

/** Voicing for a chord name (letters or Do Re Mi); empty when it is not a chord. */
export function voicingFor(name: string): number[] {
  const c = parseChord(name);
  return c ? chordVoicing(c) : [];
}

interface Voice { stop: (at: number) => void }

type CtxFactory = () => AudioContext | null;
const defaultFactory: CtxFactory = () => {
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return Ctor ? new Ctor() : null;
};

export const ATTACK = 0.25;
export const RELEASE = 0.5;

export class ChordSynth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private voices: Voice[] = [];
  private factory: CtxFactory;
  /** Overall loudness, 0 to 1. Kept low: the microphone hears this too. */
  volume: number;

  constructor(volume = 0.5, factory: CtxFactory = defaultFactory) {
    this.volume = volume;
    this.factory = factory;
  }

  /** Call from a tap: browsers only allow audio after a gesture. */
  unlock(): boolean {
    try {
      if (!this.ctx) {
        this.ctx = this.factory();
        if (!this.ctx) return false;
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.18 * this.volume;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return true;
    } catch {
      return false;
    }
  }

  /** Fade out whatever is sounding and start these notes. */
  play(midis: number[]): void {
    this.release();
    const ctx = this.ctx;
    if (!ctx || !this.master || !midis.length) return;
    const now = ctx.currentTime;
    const per = 1 / Math.sqrt(midis.length);
    this.voices = midis.map((m) => {
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1600;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(per, now + ATTACK);
      filter.connect(gain);
      gain.connect(this.master!);
      // A sine for body and a slightly detuned triangle for a little warmth.
      const oscs = [ctx.createOscillator(), ctx.createOscillator()];
      oscs[0].type = 'sine';
      oscs[1].type = 'triangle';
      oscs[0].frequency.value = midiToFreq(m);
      oscs[1].frequency.value = midiToFreq(m);
      oscs[1].detune.value = 6;
      oscs.forEach((o) => { o.connect(filter); o.start(now); });
      return {
        stop: (at: number) => {
          gain.gain.cancelScheduledValues(at);
          gain.gain.setValueAtTime(gain.gain.value, at);
          gain.gain.linearRampToValueAtTime(0, at + RELEASE);
          oscs.forEach((o) => o.stop(at + RELEASE + 0.05));
        },
      };
    });
  }

  /** Let the current chord fade away. */
  release(): void {
    const ctx = this.ctx;
    const old = this.voices;
    this.voices = [];
    if (!ctx) return;
    for (const v of old) v.stop(ctx.currentTime);
  }

  /** Stop everything and give the audio device back. */
  dispose(): void {
    this.release();
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    if (ctx) setTimeout(() => { void ctx.close().catch(() => undefined); }, (RELEASE + 0.1) * 1000);
  }
}

// Quena (Andean notched flute): key finder and fingering chart.
//
// Fingering convention (the usual Andean quena, six front holes plus one thumb hole at the back):
// - Holes are numbered 1 to 6 from the top (nearest the mouth) to the bottom. "closed" means the
//   finger or thumb covers the hole, "open" means it is uncovered, "half" means partly uncovered.
// - The lowest note (the quena's key, e.g. G on a quena in G) has all seven holes covered.
// - Going up the major scale you lift one front finger at a time from the bottom:
//   2nd = lift hole 6, 3rd = lift 5 too, ... 7th = all six front holes open (thumb still covered).
// - The next octave note (8th) is the thumb hole opened with all front holes open.
// - The second octave is the same front fingerings blown harder (overblown), with the thumb hole
//   half open to keep the high notes steady, and the top note is all open, overblown.
// The fingerings are relative to the key, so every key reuses them with transposed note names.
// Makers differ a little, so the chart is a guide: the lowest note is the part to trust.
import { SHARP_NAMES } from '../theory/chord';
import { midiToFreq, nearestNote } from './pitch';

export type HoleState = 'closed' | 'open' | 'half';

export interface QuenaNote {
  /** 0-based position in the chart, lowest first. */
  index: number;
  midi: number;
  /** Semitones above the quena's lowest note. */
  semis: number;
  /** Back (thumb) hole. */
  thumb: HoleState;
  /** Front holes 1 to 6, top to bottom. */
  holes: HoleState[];
  overblown: boolean;
}

/** Keys offered in the key picker, most common first. Values are pitch classes (0 = C). */
export const QUENA_KEYS: { name: string; pc: number }[] = [
  { name: 'G', pc: 7 },
  { name: 'A', pc: 9 },
  { name: 'F', pc: 5 },
  { name: 'D', pc: 2 },
  { name: 'C', pc: 0 },
  { name: 'E', pc: 4 },
  { name: 'B', pc: 11 },
  { name: 'A#', pc: 10 },
  { name: 'C#', pc: 1 },
  { name: 'D#', pc: 3 },
  { name: 'F#', pc: 6 },
  { name: 'G#', pc: 8 },
];

/** Pitch class of a stored key name such as "G" or "F#". Falls back to G. */
export function quenaKeyPc(name: string): number {
  const i = SHARP_NAMES.indexOf(name);
  return i >= 0 ? i : 7;
}

/** MIDI note of the lowest note: G is G4 (67), A is A4 (69), F is F4 (65), D is D4 (62). */
export function quenaLowestMidi(pc: number): number {
  const base = 58; // lowest allowed: A#3. Everything up to A4 fits in one octave from here.
  return base + ((((pc - base) % 12) + 12) % 12);
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];

/** Notes of the chart for a key, lowest first: first octave, the octave note, second octave, top note. */
export function quenaNotes(pc: number): QuenaNote[] {
  const low = quenaLowestMidi(pc);
  const out: QuenaNote[] = [];
  const front = (degree: number): HoleState[] =>
    Array.from({ length: 6 }, (_, h) => (h < 6 - degree ? 'closed' : 'open'));
  const push = (semis: number, thumb: HoleState, holes: HoleState[], overblown: boolean) =>
    out.push({ index: out.length, midi: low + semis, semis, thumb, holes, overblown });

  MAJOR.forEach((s, d) => push(s, 'closed', front(d), false));
  push(12, 'open', front(6), false);
  // The octave note above already covers the 8th degree, so the overblown run starts on the 9th.
  MAJOR.forEach((s, d) => { if (d > 0) push(12 + s, 'half', front(d), true); });
  push(24, 'open', front(6), true);
  return out;
}

/**
 * Work out the quena's key from the lowest note (all holes covered). Returns the nearest note's
 * pitch class; the octave does not matter, since a hard blow can jump up an octave.
 */
export function detectQuenaKey(freq: number, a4 = 440): { pc: number; name: string; midi: number; cents: number } | null {
  if (!(freq >= 200 && freq <= 1100)) return null;
  const { midi, cents } = nearestNote(freq, a4);
  const pc = ((midi % 12) + 12) % 12;
  return { pc, name: SHARP_NAMES[pc], midi, cents };
}

/** Frequency of every chart note, for reference. */
export const quenaFreqs = (pc: number, a4 = 440) => quenaNotes(pc).map((n) => midiToFreq(n.midi, a4));

/** Plain words for one fingering, for screen readers and for the caption under a diagram. */
export function describeFingering(n: QuenaNote): string {
  const closed = n.holes.flatMap((h, i) => (h === 'closed' ? [i + 1] : []));
  const parts: string[] = [];
  parts.push(n.thumb === 'closed' ? 'thumb hole covered' : n.thumb === 'half' ? 'thumb hole half open' : 'thumb hole open');
  if (closed.length === 0) parts.push('all front holes open');
  else if (closed.length === 6) parts.push('all six front holes covered');
  else parts.push(`front holes 1 to ${closed.length} covered, the rest open`);
  if (n.overblown) parts.push('blow a little harder');
  return parts.join(', ');
}

// Finds the easiest shape for any chord on any tuning: every string played, every chord note
// present (the 5th may be left out), at most four fingers, as low on the neck as possible.
import type { Fingering } from './types';
import { Chord, parseChord } from '../lib/theory/chord';
import { toNormal } from '../lib/theory/arrangement';

const TRIAD: Record<Chord['triad'], number[]> = {
  maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8], sus2: [0, 2, 7], sus4: [0, 5, 7], power: [0, 7],
};
const SEVENTH: Record<Chord['seventh'], number | null> = { none: null, '7': 10, maj7: 11, '6': 9, dim7: 9, m7b5: 10 };

/** Pitch classes of a chord (extensions and slash bass left out), root first. */
export function chordTones(c: Chord): number[] {
  const n = toNormal(c);
  const intervals = [...TRIAD[n.triad]];
  const s = SEVENTH[n.seventh];
  if (s !== null) intervals.push(s);
  return [...new Set(intervals.map((i) => (n.root + i) % 12))];
}

const MAX_FRET = 12;
const SPAN = 4; // frets above the lowest fretted note; wider shapes cost more, so they are a last resort

function fingersNeeded(frets: number[]): number {
  const fretted = frets.filter((f) => f > 0);
  if (!fretted.length) return 0;
  const low = Math.min(...fretted);
  const atLow = fretted.filter((f) => f === low).length;
  // Several strings on the lowest fret can share one finger (a barre).
  return fretted.length - (atLow > 1 ? atLow - 1 : 0);
}

function cost(frets: number[]): number {
  const fretted = frets.filter((f) => f > 0);
  const top = Math.max(0, ...frets);
  return top * 3 + fretted.length + (fretted.length ? top - Math.min(...fretted) : 0);
}

export function findVoicing(tuning: number[], chord: Chord): Fingering | null {
  const tones = chordTones(chord);
  const fifth = (chord.root + 7) % 12;
  let best: { frets: number[]; cost: number } | null = null;

  for (let low = 1; low <= MAX_FRET - SPAN; low++) {
    // Each string: open, or a fret in this window, sounding a chord note.
    const options = tuning.map((open) =>
      [0, ...Array.from({ length: SPAN + 1 }, (_, i) => low + i)].filter((f) => tones.includes((open + f) % 12)),
    );
    if (options.some((o) => o.length === 0)) continue;
    const frets: number[] = [];
    const walk = (i: number) => {
      if (i === tuning.length) {
        const sounding = new Set(frets.map((f, s) => (tuning[s] + f) % 12));
        const missing = tones.filter((t) => !sounding.has(t));
        if (missing.length > 1 || (missing.length === 1 && (missing[0] !== fifth || tones.length < 4))) return;
        if (fingersNeeded(frets) > 4) return;
        const c = cost(frets) + missing.length * 4;
        if (!best || c < best.cost) best = { frets: [...frets], cost: c };
        return;
      }
      for (const f of options[i]) { frets.push(f); walk(i + 1); frets.pop(); }
    };
    walk(0);
  }
  if (!best) return null;
  const found: number[] = (best as { frets: number[] }).frets;
  const fretted = found.filter((f) => f > 0);
  const low = fretted.length ? Math.min(...fretted) : 0;
  const barre = fretted.filter((f) => f === low).length > 2 && low > 0 ? low : undefined;
  return barre ? { frets: found, barre } : { frets: found };
}

/** Memoised lookup by chord name for one tuning. */
export function voicer(tuning: number[]) {
  const cache = new Map<string, Fingering | null>();
  return (name: string): Fingering | null => {
    if (!cache.has(name)) {
      const c = parseChord(name);
      cache.set(name, c ? findVoicing(tuning, c) : null);
    }
    return cache.get(name)!;
  };
}

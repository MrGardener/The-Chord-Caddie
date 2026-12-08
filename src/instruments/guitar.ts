// Guitar voicings: beginner open shapes first, then movable E- and A-shape barre chords.
import type { Fingering, Instrument } from './types';
import { parseChord, noteName, basicSuffix, Chord } from '../lib/theory/chord';
import { toNormal, toSimple } from '../lib/theory/arrangement';

type F = (number | null)[];
const x = null;

const OPEN: Record<string, F> = {
  C: [x, 3, 2, 0, 1, 0], Cmaj7: [x, 3, 2, 0, 0, 0], C7: [x, 3, 2, 3, 1, 0],
  D: [x, x, 0, 2, 3, 2], Dm: [x, x, 0, 2, 3, 1], D7: [x, x, 0, 2, 1, 2], Dmaj7: [x, x, 0, 2, 2, 2],
  Dm7: [x, x, 0, 2, 1, 1], Dsus2: [x, x, 0, 2, 3, 0], Dsus4: [x, x, 0, 2, 3, 3],
  E: [0, 2, 2, 1, 0, 0], Em: [0, 2, 2, 0, 0, 0], E7: [0, 2, 0, 1, 0, 0], Em7: [0, 2, 0, 0, 0, 0], Esus4: [0, 2, 2, 2, 0, 0],
  Fmaj7: [x, x, 3, 2, 1, 0],
  G: [3, 2, 0, 0, 0, 3], G7: [3, 2, 0, 0, 0, 1], Gmaj7: [3, 2, 0, 0, 0, 2],
  A: [x, 0, 2, 2, 2, 0], Am: [x, 0, 2, 2, 1, 0], A7: [x, 0, 2, 0, 2, 0], Am7: [x, 0, 2, 0, 1, 0],
  Amaj7: [x, 0, 2, 1, 2, 0], Asus2: [x, 0, 2, 2, 0, 0], Asus4: [x, 0, 2, 2, 3, 0],
  B7: [x, 2, 1, 2, 0, 2],
  'D/F#': [2, x, 0, 2, 3, 2], 'G/B': [x, 2, 0, 0, 0, 3], 'C/G': [3, 3, 2, 0, 1, 0],
};

const E_SHAPES: Record<string, F> = {
  '': [0, 2, 2, 1, 0, 0], m: [0, 2, 2, 0, 0, 0], '7': [0, 2, 0, 1, 0, 0], m7: [0, 2, 0, 0, 0, 0],
  sus4: [0, 2, 2, 2, 0, 0], maj7: [0, x, 1, 1, 0, x], '5': [0, 2, 2, x, x, x],
};
const A_SHAPES: Record<string, F> = {
  '': [x, 0, 2, 2, 2, 0], m: [x, 0, 2, 2, 1, 0], '7': [x, 0, 2, 0, 2, 0], m7: [x, 0, 2, 0, 1, 0],
  maj7: [x, 0, 2, 1, 2, 0], sus2: [x, 0, 2, 2, 0, 0], sus4: [x, 0, 2, 2, 3, 0], '7sus4': [x, 0, 2, 0, 3, 0],
  dim: [x, 0, 1, 2, 1, x], m7b5: [x, 0, 1, 0, 1, x], dim7: [x, 0, 1, 2, 1, 2], aug: [x, 0, 3, 2, 2, 1],
  '6': [x, 0, 2, 2, 2, 2], m6: [x, 0, 2, 2, 1, 2], mMaj7: [x, 0, 2, 1, 1, 0], '5': [x, 0, 2, 2, x, x],
};

function barre(c: Chord, suffix: string): Fingering | null {
  const options: Fingering[] = [];
  const add = (shape: F | undefined, open: number) => {
    if (!shape) return;
    const fret = ((c.root - open + 12) % 12) || 12;
    options.push({ frets: shape.map((f) => (f === null ? null : f + fret)), barre: fret });
  };
  add(E_SHAPES[suffix], 4);
  add(A_SHAPES[suffix], 9);
  options.sort((a, b) => a.barre! - b.barre!);
  return options[0] ?? null;
}

export function guitarVoicing(name: string): Fingering | null {
  if (OPEN[name]) return { frets: OPEN[name] };
  const c = parseChord(name);
  if (!c) return null;
  const sharpName = noteName(c.root, false) + c.suffix + (c.bass !== undefined ? '/' + noteName(c.bass, false) : '');
  if (OPEN[sharpName]) return { frets: OPEN[sharpName] };
  // Fall back to the nearest playable form: same chord without extras, then the plain triad.
  for (const form of [toNormal({ ...c, bass: undefined }), toSimple(c)]) {
    const suffix = basicSuffix(form.triad, form.seventh);
    const key = noteName(form.root, false) + suffix;
    if (OPEN[key]) return { frets: OPEN[key] };
    const b = barre(form, suffix);
    if (b) return b;
  }
  return null;
}

export const guitar: Instrument = {
  id: 'guitar',
  name: 'Guitar',
  stringNames: ['E', 'A', 'D', 'G', 'B', 'E'],
  stringLabels: ['low E string', 'A string', 'D string', 'G string', 'B string', 'high E string'],
  tuning: [40, 45, 50, 55, 59, 64],
  skipLowStrings: true,
  voicing: guitarVoicing,
};

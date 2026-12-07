// Key detection, scale degrees and the two starting-chord modes.
import { Chord, Triad, noteName, transposeChord, basicSuffix } from './chord';

export type Mode = 'major' | 'minor';
export interface Key { tonic: number; mode: Mode }

const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];
const MINOR_STEPS = [0, 2, 3, 5, 7, 8, 10];
const MAJOR_QUALITIES: Triad[] = ['maj', 'min', 'min', 'maj', 'maj', 'min', 'dim'];
// Natural minor, with a major V (harmonic minor) since that is what most songs use.
const MINOR_QUALITIES: Triad[] = ['min', 'dim', 'maj', 'min', 'maj', 'maj', 'maj'];

const FLAT_MAJOR = new Set([5, 10, 3, 8, 1, 6]); // F Bb Eb Ab Db Gb
const FLAT_MINOR = new Set([2, 7, 0, 5, 10, 3]); // Dm Gm Cm Fm Bbm Ebm

export const steps = (m: Mode) => (m === 'major' ? MAJOR_STEPS : MINOR_STEPS);
export const qualities = (m: Mode) => (m === 'major' ? MAJOR_QUALITIES : MINOR_QUALITIES);

export function keyUsesFlats(k: Key): boolean {
  return (k.mode === 'major' ? FLAT_MAJOR : FLAT_MINOR).has(k.tonic);
}

export function keyName(k: Key): string {
  return noteName(k.tonic, keyUsesFlats(k)) + (k.mode === 'minor' ? 'm' : '');
}

/** Reduce a chord to the triad family used for diatonic matching. */
function family(c: Chord): Triad {
  if (c.triad === 'sus2' || c.triad === 'sus4' || c.triad === 'power' || c.triad === 'aug') return 'maj';
  return c.triad;
}

/** Scale degree index (0-6) of a chord in a key, or -1 if its root is not in the scale. */
export function degreeOf(c: Chord, k: Key): number {
  const interval = (c.root - k.tonic + 12) % 12;
  return steps(k.mode).indexOf(interval);
}

export function isDiatonic(c: Chord, k: Key): boolean {
  const d = degreeOf(c, k);
  if (d < 0) return false;
  const q = qualities(k.mode)[d];
  const f = family(c);
  return f === q || (k.mode === 'minor' && d === 4 && f === 'min');
}

/** Best-fit key for a chord sequence. Ties favour a key whose tonic starts or ends the song. */
export function detectKey(chords: Chord[]): Key {
  if (chords.length === 0) return { tonic: 0, mode: 'major' };
  let best: Key = { tonic: chords[0].root, mode: 'major' };
  let bestScore = -Infinity;
  const first = chords[0];
  const last = chords[chords.length - 1];
  for (const mode of ['major', 'minor'] as Mode[]) {
    for (let tonic = 0; tonic < 12; tonic++) {
      const k = { tonic, mode };
      let score = 0;
      for (const c of chords) score += isDiatonic(c, k) ? 1 : -1;
      const tonicQ = mode === 'major' ? 'maj' : 'min';
      if (first.root === tonic && family(first) === tonicQ) score += 1.5;
      if (last.root === tonic && family(last) === tonicQ) score += 1;
      if (mode === 'minor') score -= 0.25; // prefer the major reading when it is a tie
      if (score > bestScore) { bestScore = score; best = k; }
    }
  }
  return best;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/** Roman numeral for a chord in a key, e.g. "vi", "V", "bVII". */
export function romanOf(c: Chord, k: Key): string {
  const interval = (c.root - k.tonic + 12) % 12;
  let d = steps(k.mode).indexOf(interval);
  let prefix = '';
  if (d < 0) {
    d = steps(k.mode).indexOf((interval + 1) % 12);
    prefix = 'b';
    if (d < 0) { d = steps(k.mode).indexOf((interval + 11) % 12); prefix = '#'; }
  }
  const r = ROMAN[d];
  const f = family(c);
  return prefix + (f === 'min' || f === 'dim' ? r.toLowerCase() : r) + (f === 'dim' ? '°' : '');
}

// ---------- Starting chord ----------

export type StartMode = 'shift' | 'fit';

export interface Substitution { from: Chord; to: Chord; reason: string }
export interface StartResult { chords: Chord[]; key: Key; substitutions: Substitution[] }

/** Mode A — Move everything: every chord moves by the interval from the first chord to the new one. */
export function parallelShift(chords: Chord[], start: Chord, key: Key): StartResult {
  if (chords.length === 0) return { chords, key, substitutions: [] };
  const interval = (start.root - chords[0].root + 12) % 12;
  return {
    chords: chords.map((c) => transposeChord(c, interval)),
    key: { tonic: (key.tonic + interval) % 12, mode: key.mode },
    substitutions: [],
  };
}

/**
 * Mode B — Fit to new key: the chosen chord keeps the job the old first chord had (same scale degree),
 * switching between major and minor key when that is the only way the chosen chord fits. Every
 * diatonic chord is then rebuilt on the same degree of the new key; chords outside the key move by
 * the same interval as the key.
 */
export function keyAwareFit(chords: Chord[], start: Chord, key: Key): StartResult {
  if (chords.length === 0) return { chords, key, substitutions: [] };
  const first = chords[0];
  let d = degreeOf(first, key);
  if (d < 0) return parallelShift(chords, start, key); // first chord is outside the key: nothing to keep

  const startFamily = family(start);
  let newKey: Key | null = null;
  for (const mode of [key.mode, key.mode === 'major' ? 'minor' : 'major'] as Mode[]) {
    if (qualities(mode)[d] === startFamily) {
      newKey = { tonic: (start.root - steps(mode)[d] + 12) % 12, mode };
      break;
    }
  }
  if (!newKey) {
    // e.g. a diminished starting chord: treat the chosen chord as home.
    newKey = { tonic: start.root, mode: startFamily === 'min' ? 'minor' : 'major' };
    d = 0;
  }

  const subs: Substitution[] = [];
  const out = chords.map((c, i) => {
    const deg = degreeOf(c, key);
    if (deg < 0 || !isDiatonic(c, key)) {
      return transposeChord(c, (newKey!.tonic - key.tonic + 12) % 12);
    }
    const root = (newKey!.tonic + steps(newKey!.mode)[deg]) % 12;
    const triad = qualities(newKey!.mode)[deg];
    const keepShape = family(c) === triad; // quality survives the move: keep the original suffix
    const next: Chord = keepShape
      ? { ...c, root, bass: c.bass === undefined ? undefined : (c.bass - c.root + root + 12) % 12 }
      : { root, triad, seventh: c.seventh === 'none' ? 'none' : c.seventh === 'maj7' && triad === 'min' ? '7' : c.seventh, suffix: '', extended: false };
    if (!keepShape) {
      next.suffix = basicSuffix(next.triad, next.seventh);
      const dup = (x: Chord) => x.root === c.root && x.suffix === c.suffix;
      if (i > 0 && !dup(first) && !subs.some((u) => dup(u.from))) subs.push({ from: c, to: next, reason: `${ROMAN[deg]} chord in ${keyName(newKey!)} is ${triad === 'min' ? 'minor' : triad === 'dim' ? 'diminished' : 'major'}` });
    }
    return next;
  });
  return { chords: out, key: newKey, substitutions: subs };
}

export function applyStartChord(chords: Chord[], start: Chord, key: Key, mode: StartMode): StartResult {
  return mode === 'shift' ? parallelShift(chords, start, key) : keyAwareFit(chords, start, key);
}

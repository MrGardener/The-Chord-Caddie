// Simple / Normal / Most Complete derived from one baseline.
import { Chord, basicSuffix } from './chord';
import { Key, degreeOf, isDiatonic } from './key';

export type Arrangement = 'simple' | 'normal' | 'complete';

export const ARRANGEMENT_LABELS: Record<Arrangement, { name: string; hint: string }> = {
  simple: { name: 'Simple', hint: 'Basic open chords, no 7ths or slash chords' },
  normal: { name: 'Normal', hint: 'The chords as the song is usually played' },
  complete: { name: 'Most Complete', hint: 'Full voicings: 7ths, slash chords, extensions' },
};

/** Simple: plain major / minor (diminished kept). */
export function toSimple(c: Chord): Chord {
  const triad = c.triad === 'min' ? 'min' : c.triad === 'dim' ? 'dim' : 'maj';
  return { root: c.root, triad, seventh: 'none', suffix: basicSuffix(triad, 'none'), extended: false };
}

/** Normal: triad + seventh / sus, no extensions or slash bass. */
export function toNormal(c: Chord): Chord {
  if (!c.extended && c.bass === undefined) return c;
  const triad = c.triad === 'power' ? 'maj' : c.triad;
  return { root: c.root, triad, seventh: c.seventh, suffix: basicSuffix(triad, c.seventh), extended: false };
}

/**
 * Most Complete: keep anything already rich; plain diatonic triads get their natural seventh
 * (Imaj7, ii m7, iii m7, IVmaj7, V7, vi m7) so a simple chart still has a fuller version.
 */
export function toComplete(c: Chord, key: Key): Chord {
  if (c.seventh !== 'none' || c.extended || c.bass !== undefined) return c;
  if (c.triad !== 'maj' && c.triad !== 'min') return c;
  if (!isDiatonic(c, key)) return c;
  const d = degreeOf(c, key);
  const dominant = d === 4 || (key.mode === 'minor' && d === 6);
  const seventh: Chord['seventh'] = c.triad === 'min' || dominant ? '7' : 'maj7';
  return { ...c, seventh, suffix: basicSuffix(c.triad, seventh) };
}

export function arrange(c: Chord, a: Arrangement, key: Key): Chord {
  if (a === 'simple') return toSimple(c);
  if (a === 'normal') return toNormal(c);
  return toComplete(c, key);
}

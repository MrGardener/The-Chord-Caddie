// Other ways to play a chord: an easy version, a one-finger version, and the same shapes moved
// up the neck (an open shape slid up N frets is the chord N half steps higher; the index finger
// lies across the neck where the open strings were).
import type { Fingering, Instrument } from './types';
import { Fingers, assignFingers, easiestFingers, fingerCount } from './fingers';
import { chordTones } from './search';
import { Chord, parseChord, basicSuffix } from '../lib/theory/chord';
import { toSimple } from '../lib/theory/arrangement';

export type ShapeKind = 'usual' | 'easy' | 'one-finger' | 'moved';

export interface ShapeOption {
  kind: ShapeKind;
  title: string;
  /** One or two plain sentences on what is different about this way. */
  note: string;
  fingering: Fingering;
}

const MAX_FRET = 12;
const SPAN = 3;
const ROOT_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const ordinal = (n: number) =>
  n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');

const key = (f: Fingering) => f.frets.map((x) => (x === null ? 'x' : x)).join('-');
const fingersOf = (f: Fingering): Fingers => f.fingers ?? assignFingers(f.frets) ?? f.frets.map(() => null);
const minStrings = (inst: Instrument) => (inst.skipLowStrings ? 3 : inst.tuning.length);

/** Every note of the chord sounds (the 5th may be left out of a four-note chord), and nothing else. */
function fits(inst: Instrument, frets: (number | null)[], tones: number[], root: number): number | null {
  const sounding = new Set<number>();
  for (let s = 0; s < frets.length; s++) {
    const f = frets[s];
    if (f === null) continue;
    const pc = (inst.tuning[s] + f) % 12;
    if (!tones.includes(pc)) return null;
    sounding.add(pc);
  }
  const missing = tones.filter((t) => !sounding.has(t));
  if (missing.length > 1 || (missing.length === 1 && (missing[0] !== (root + 7) % 12 || tones.length < 4))) return null;
  return missing.length;
}

/** Strings left out from the low side: none, or (guitar) a few, keeping at least three. */
function mutePrefixes(inst: Instrument): number[] {
  return Array.from({ length: inst.tuning.length - minStrings(inst) + 1 }, (_, k) => k);
}

function lowestIsRoot(inst: Instrument, frets: (number | null)[], root: number): boolean {
  let lowest = Infinity;
  frets.forEach((f, s) => { if (f !== null) lowest = Math.min(lowest, inst.tuning[s] + f); });
  return lowest % 12 === root;
}

/** Lower is easier: few fingers, low on the neck, all the strings, the chord's own note lowest. */
function easiness(inst: Instrument, frets: (number | null)[], fingers: Fingers, root: number): number {
  const skip = frets.filter((f) => f === null).length;
  const top = Math.max(0, ...frets.map((f) => f ?? 0));
  return fingerCount(fingers) * 6 + top * 2 + skip * 2 + (lowestIsRoot(inst, frets, root) ? 0 : 3);
}

/** The shape with the fewest fingers, preferring more strings, low frets and the root in the bass. */
export function easyShape(inst: Instrument, c: Chord): Fingering | null {
  const tones = chordTones(c);
  const n = inst.tuning.length;
  let best: { f: Fingering; score: number } | null = null;
  for (const skip of mutePrefixes(inst)) {
    for (let low = 1; low <= MAX_FRET - SPAN; low++) {
      const options = inst.tuning.map((open, s) =>
        s < skip ? [null] : [0, ...Array.from({ length: SPAN + 1 }, (_, i) => low + i)].filter((f) => tones.includes((open + f) % 12)),
      );
      if (options.some((o) => o.length === 0)) continue;
      const frets: (number | null)[] = [];
      const walk = (i: number) => {
        if (i === n) {
          const missing = fits(inst, frets, tones, c.root);
          if (missing === null) return;
          const fingers = easiestFingers(frets);
          if (!fingers) return;
          const score = easiness(inst, frets, fingers, c.root) + missing * 3;
          if (!best || score < best.score) best = { f: { frets: [...frets], fingers }, score };
          return;
        }
        for (const f of options[i]) { frets.push(f); walk(i + 1); frets.pop(); }
      };
      walk(0);
    }
  }
  return (best as { f: Fingering } | null)?.f ?? null;
}

/**
 * A shape needing one finger at most: a single fretted note, or one finger lying flat across
 * neighbouring strings at the same fret (everything else open, or left out on the guitar's low side).
 */
export function oneFingerShape(inst: Instrument, c: Chord): Fingering | null {
  const tones = chordTones(c);
  const n = inst.tuning.length;
  let best: { f: Fingering; score: number } | null = null;
  const consider = (frets: (number | null)[], fret: number, skip: number) => {
    const missing = fits(inst, frets, tones, c.root);
    if (missing === null) return;
    const score = fret * 3 + skip * 2 + missing * 3 + (lowestIsRoot(inst, frets, c.root) ? 0 : 3);
    if (!best || score < best.score) {
      best = { f: { frets: [...frets], fingers: frets.map((f) => (f ? 1 : null)) }, score };
    }
  };
  for (const skip of mutePrefixes(inst)) {
    const base = inst.tuning.map((_, s) => (s < skip ? null : 0));
    consider(base, 0, skip); // no fingers at all
    for (let fret = 1; fret <= 5; fret++) {
      for (let a = skip; a < n; a++) {
        for (let b = a; b < n; b++) {
          consider(base.map((f, s) => (s >= a && s <= b ? fret : f)), fret, skip);
        }
      }
    }
  }
  return (best as { f: Fingering } | null)?.f ?? null;
}

/**
 * The instrument's open shapes for other chords of the same kind, slid up the neck to this chord.
 * Open strings become a barre (finger 1), every other finger moves up one number.
 */
export function movedShapes(inst: Instrument, name: string): { from: string; frets: number; f: Fingering }[] {
  const c = parseChord(name);
  if (!c || c.bass !== undefined) return [];
  const suffix = name.replace(/^[A-G][#b]?/, '');
  const out: { from: string; frets: number; f: Fingering }[] = [];
  for (const rootName of ROOT_NAMES) {
    const from = rootName + suffix;
    const base = inst.voicing(from);
    if (!base || base.barre || !base.frets.includes(0)) continue;
    const top = Math.max(0, ...base.frets.map((f) => f ?? 0));
    if (top > 3) continue; // a stretched open shape only gets harder up the neck
    const d = (c.root - parseChord(rootName)!.root + 12) % 12;
    if (d === 0 || top + d > MAX_FRET) continue;
    const original = fingersOf(base);
    if (original.some((x) => x !== null && x + 1 > 4)) continue;
    const frets = base.frets.map((f) => (f === null ? null : f + d));
    const fingers = base.frets.map((f, s) => (f === null ? null : f === 0 ? 1 : original[s]! + 1));
    const opens = base.frets.filter((f) => f === 0).length;
    out.push({ from, frets: d, f: opens > 1 ? { frets, barre: d, fingers } : { frets, fingers } });
  }
  return out.sort((a, b) => a.frets - b.frets);
}

/** Every way worth showing for a chord: the usual shape first, then easier ones, then up the neck. */
export function shapeOptions(inst: Instrument, name: string): ShapeOption[] {
  const c = parseChord(name);
  const usual = inst.voicing(name);
  const out: ShapeOption[] = [];
  const seen = new Set<string>();
  const add = (o: ShapeOption) => {
    if (seen.has(key(o.fingering))) return;
    seen.add(key(o.fingering));
    out.push(o);
  };
  if (usual) add({ kind: 'usual', title: 'Usual way', note: 'The shape most teachers start with.', fingering: usual });
  if (!c) return out;
  const usualCount = usual ? fingerCount(fingersOf(usual)) : 9;
  const usualScore = usual && c ? easiness(inst, usual.frets, fingersOf(usual), c.root) : Infinity;
  const easier = (f: Fingering | null): f is Fingering =>
    !!f && fingerCount(f.fingers!) > 0 && fingerCount(f.fingers!) < usualCount && easiness(inst, f.frets, f.fingers!, c!.root) < usualScore;
  const strings = (f: Fingering) => f.frets.filter((x) => x !== null).length;
  const leftOut = (f: Fingering) => {
    const k = f.frets.length - strings(f);
    return k ? ` Play only the top ${strings(f)} strings.` : '';
  };

  // Easy: fewer fingers for the same chord, else the plain chord (C for Cmaj7).
  let easy = easyShape(inst, c);
  let simpler: string | null = null;
  if (!easier(easy) && usualCount >= 3 && (c.seventh !== 'none' || c.extended || c.triad !== toSimple(c).triad)) {
    const s = toSimple(c);
    const plain = ROOT_NAMES.find((r) => parseChord(r)!.root === c.root)! + basicSuffix(s.triad, s.seventh);
    if (plain !== name) {
      easy = easyShape(inst, s);
      simpler = plain;
    }
  }
  if (easier(easy)) {
    const k = fingerCount(easy.fingers!);
    add({
      kind: 'easy',
      title: 'Easy version',
      note: (simpler ? `Plays ${simpler} instead of ${name}: it sounds close enough to strum along. ` : '') +
        `Only ${k} finger${k === 1 ? '' : 's'}.${leftOut(easy)}`,
      fingering: easy,
    });
  }

  const one = oneFingerShape(inst, c);
  if (one) {
    const fretted = one.frets.filter((x): x is number => !!x);
    add({
      kind: 'one-finger',
      title: fretted.length ? 'One finger' : 'No fingers',
      note: (fretted.length === 0
        ? 'Just strum the open strings.'
        : fretted.length === 1
          ? 'One fingertip on one string.'
          : `Lay your index finger flat across ${fretted.length} strings at the ${ordinal(fretted[0])} fret, like a little bridge.`) + leftOut(one),
      fingering: one,
    });
  }

  for (const m of movedShapes(inst, name).slice(0, 4)) {
    const opens = m.f.fingers!.filter((x) => x === 1).length;
    add({
      kind: 'moved',
      title: `${m.from} shape, ${m.frets} fret${m.frets === 1 ? '' : 's'} up`,
      note: `Make the ${m.from} shape ${m.frets} fret${m.frets === 1 ? '' : 's'} higher, each finger one number up (1 becomes 2, 2 becomes 3…). ` +
        (opens > 1
          ? `Your index finger lies across the ${ordinal(m.frets)} fret where ${m.from} had open strings (a barre).`
          : `Your index finger presses the ${ordinal(m.frets)} fret where ${m.from} had an open string.`),
      fingering: m.f,
    });
  }
  return out;
}

/** Common chords this instrument can play with one finger (or none), for a quick-start list. */
export function oneFingerChords(inst: Instrument): { name: string; f: Fingering }[] {
  const out: { name: string; f: Fingering }[] = [];
  for (const suffix of ['', 'm', '7', 'm7']) {
    for (const r of ROOT_NAMES) {
      const c = parseChord(r + suffix)!;
      const f = oneFingerShape(inst, c);
      if (f) out.push({ name: r + suffix, f });
    }
  }
  return out;
}

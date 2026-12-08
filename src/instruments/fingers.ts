// Which finger goes where, and the shape explained in words.
import type { Fingering, Instrument } from './types';

export type Fingers = (number | null)[];

/**
 * Finger numbers per string (1 index, 2 middle, 3 ring, 4 pinky; null = open or not played),
 * or null when the shape would need more than four fingers.
 * - Notes take fingers in order of fret, then string.
 * - Only when that needs a fifth finger, the strings on the lowest fret share finger 1 as a
 *   barre, provided every string between them is fretted too (a barre would mute an open string).
 * - A shape with only one or two notes in open position uses the natural finger for its fret
 *   (ukulele C: ring finger on the 3rd fret).
 */
export function assignFingers(frets: (number | null)[]): Fingers | null {
  const fretted = frets.map((f, s) => ({ f: f ?? 0, s })).filter((n) => n.f > 0);
  if (!fretted.length) return frets.map(() => null);
  // Separate fingers when they fit; a barre only when the shape needs it.
  return place(frets, fretted, false) ?? place(frets, fretted, true);
}

/**
 * The fewest fingers for a shape: a barre when it saves fingers (x02220: one finger across
 * three strings), otherwise separate fingers.
 */
export function easiestFingers(frets: (number | null)[]): Fingers | null {
  const fretted = frets.map((f, s) => ({ f: f ?? 0, s })).filter((n) => n.f > 0);
  if (!fretted.length) return frets.map(() => null);
  const separate = place(frets, fretted, false);
  let barre = place(frets, fretted, true);
  // Only a clean barre: no other finger presses a string under it.
  if (barre) {
    const under = barre.map((x, s) => (x === 1 ? s : -1)).filter((s) => s >= 0);
    if (barre.slice(under[0], under[under.length - 1] + 1).some((x) => x !== 1)) barre = null;
  }
  if (!separate || !barre) return separate ?? barre;
  return fingerCount(barre) < fingerCount(separate) ? barre : separate;
}

/** How many fingers a shape uses (a barre counts once). */
export function fingerCount(fingers: Fingers): number {
  return new Set(fingers.filter((x) => x !== null)).size;
}

function place(frets: (number | null)[], fretted: { f: number; s: number }[], barre: boolean): Fingers | null {
  const out: Fingers = frets.map(() => null);
  let rest = [...fretted];
  let next = 1;
  if (barre) {
    const low = Math.min(...fretted.map((n) => n.f));
    const atLow = fretted.filter((n) => n.f === low).map((n) => n.s);
    const first = atLow[0], last = atLow[atLow.length - 1];
    // A barre would mute an open string lying under it.
    if (atLow.length < 2 || !frets.slice(first, last + 1).every((f) => (f ?? 0) >= low)) return null;
    atLow.forEach((s) => (out[s] = 1));
    rest = fretted.filter((n) => n.f !== low);
    next = 2;
  }
  rest.sort((a, b) => a.f - b.f || a.s - b.s);
  const low = Math.min(...fretted.map((n) => n.f));
  const offset = !barre && rest.length <= 2 && Math.max(...rest.map((n) => n.f)) <= 4
    ? Math.min(4 - rest.length, rest[0].f - 1)
    : 0;
  // Over a barre, one finger per fret when it fits (F#m: ring and pinky two frets up).
  for (const perFret of barre ? [true, false] : [false]) {
    const tryOut = [...out];
    let n = next;
    let ok = true;
    for (const note of rest) {
      const finger = perFret ? Math.max(n, 1 + note.f - low) : n + offset;
      n = (perFret ? finger : n) + 1;
      if (finger > 4) { ok = false; break; }
      tryOut[note.s] = finger;
    }
    if (ok) return tryOut;
  }
  return null;
}

export const FINGER_NAMES = ['', 'Index', 'Middle', 'Ring', 'Pinky'];
const ordinal = (n: number) => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');

/** The shape as numbered steps a beginner can follow. */
export function describeShape(instrument: Instrument, f: Fingering): string[] {
  const fingers = f.fingers ?? assignFingers(f.frets) ?? [];
  const label = (s: number) => instrument.stringLabels?.[s] ?? `${instrument.stringNames[s]} string`;
  const steps: string[] = [];

  const used = [...new Set(fingers.filter((x): x is number => x !== null))].sort();
  for (const finger of used) {
    const strings = fingers.map((x, s) => (x === finger ? s : -1)).filter((s) => s >= 0);
    const fret = f.frets[strings[0]]!;
    steps.push(
      strings.length > 1
        ? `${FINGER_NAMES[finger]} finger (${finger}): lay it flat across the ${ordinal(fret)} fret, from the ${label(strings[0])} to the ${label(strings[strings.length - 1])} (a barre)`
        : `${FINGER_NAMES[finger]} finger (${finger}): ${ordinal(fret)} fret of the ${label(strings[0])}`,
    );
  }

  const open = f.frets.map((x, s) => (x === 0 ? s : -1)).filter((s) => s >= 0);
  const muted = f.frets.map((x, s) => (x === null ? s : -1)).filter((s) => s >= 0);
  if (open.length) steps.push(`Let ${open.length === f.frets.length ? 'every string' : open.map(label).join(', ')} ring open`);
  if (muted.length) steps.push(`Don't play the ${muted.map(label).join(' or the ')} (×)`);
  const firstPlayed = f.frets.findIndex((x) => x !== null);
  steps.push(firstPlayed > 0 ? `Strum from the ${label(firstPlayed)} down` : 'Strum all the strings');
  return steps;
}

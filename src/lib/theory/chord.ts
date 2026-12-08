// Chord parsing, spelling and transposition.

export const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

const NATURAL: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export type Triad = 'maj' | 'min' | 'dim' | 'aug' | 'sus2' | 'sus4' | 'power';
export type Seventh = 'none' | '7' | 'maj7' | '6' | 'dim7' | 'm7b5';

export interface Chord {
  root: number; // pitch class 0-11
  triad: Triad;
  seventh: Seventh;
  /** Everything after the root as written, minus the slash bass (e.g. "m7add11"). */
  suffix: string;
  /** True when the chord has notes beyond a triad + seventh (9, 11, 13, add, altered). */
  extended: boolean;
  bass?: number;
}

const CHORD_RE =
  /^([A-G])(#|b)?((?:maj|min|dim|aug|sus|add|m|M|°|ø|\+|-|Δ|\d|#|b|\(|\))*)(?:\/([A-G])(#|b)?)?$/;

export function pitchClass(letter: string, accidental?: string): number {
  const base = NATURAL[letter];
  const shift = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
  return (base + shift + 12) % 12;
}

export function parseNote(name: string): number | null {
  const m = /^([A-G])(#|b)?$/.exec(name.trim());
  return m ? pitchClass(m[1], m[2]) : null;
}

export type ChordNaming = 'letters' | 'solfege';

const SUPERSCRIPT: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
};
const SOLFEGE_LETTER: Record<string, string> = { do: 'C', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' };
const LETTER_SOLFEGE: Record<string, string> = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
// Capitalised (Do) or all caps (DO) only: lower-case words in lyrics are never chords.
const SOLFEGE_RE = /^(Do|Re|Mi|Fa|Sol|La|Si|DO|RE|MI|FA|SOL|LA|SI)(#|b)?(.*?)(?:\/(Do|Re|Mi|Fa|Sol|La|Si|DO|RE|MI|FA|SOL|LA|SI|[A-G])(#|b)?)?$/;

function cleanText(text: string): string {
  return text.trim().replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => SUPERSCRIPT[c]).replace(/♯/g, '#').replace(/♭/g, 'b');
}

/**
 * Chord name in letter spelling, whatever naming it was written in (Lam7 → Am7, Fam# → F#m, Do/Mi → C/E).
 * Null when the text is not a chord.
 */
export function canonicalChordName(text: string): string | null {
  let t = cleanText(text);
  // Letter chord over a solfège bass (C/Mi).
  const mixed = /^([A-G].*)\/(Do|Re|Mi|Fa|Sol|La|Si|DO|RE|MI|FA|SOL|LA|SI)(#|b)?$/.exec(t);
  if (mixed) t = `${mixed[1]}/${SOLFEGE_LETTER[mixed[2].toLowerCase()]}${mixed[3] ?? ''}`;
  const sol = SOLFEGE_RE.exec(t);
  let out = t;
  if (sol) {
    let [, root, acc, rest, bass, bassAcc] = sol;
    // The book writes F#m as "Fam#": the sharp after the m belongs to the root.
    if (!acc && rest.startsWith('m#')) { acc = '#'; rest = 'm' + rest.slice(2); }
    const bl = bass ? (SOLFEGE_LETTER[bass.toLowerCase()] ?? bass) : '';
    out = SOLFEGE_LETTER[root.toLowerCase()] + (acc ?? '') + rest + (bl ? '/' + bl + (bassAcc ?? '') : '');
  }
  return CHORD_RE.test(out) ? out : null;
}

/** Which naming a chord name is written in, or null when it is not a chord. */
export function chordNaming(text: string): ChordNaming | null {
  const t = cleanText(text);
  if (SOLFEGE_RE.test(t) && canonicalChordName(t)) return 'solfege';
  return CHORD_RE.test(t) ? 'letters' : null;
}

/** Root of a letter-spelled name in solfège (A → La, F# → Fa#, Bb → Sib). */
const noteLetterToSolfege = (n: string) => LETTER_SOLFEGE[n[0]] + n.slice(1);

/** A chord name (any naming) written in the requested naming, keeping its spelling and suffix. */
export function chordNameAs(text: string, naming: ChordNaming): string {
  const c = canonicalChordName(text);
  if (!c) return text;
  if (naming === 'letters') return c;
  const m = /^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/.exec(c)!;
  return noteLetterToSolfege(m[1]) + m[2] + (m[3] ? '/' + noteLetterToSolfege(m[3]) : '');
}

export function parseChord(text: string): Chord | null {
  const canon = canonicalChordName(text);
  if (!canon) return null;
  const m = CHORD_RE.exec(canon);
  if (!m) return null;
  const [, letter, acc, rawSuffix, bassLetter, bassAcc] = m;
  const s = rawSuffix;
  // Reject suffixes that are clearly words (e.g. "Am" is fine, "Amazing" never matches the regex anyway)
  let triad: Triad = 'maj';
  let seventh: Seventh = 'none';
  if (/^(dim7|°7)/.test(s)) { triad = 'dim'; seventh = 'dim7'; }
  else if (/^(m7b5|ø|min7b5|-7b5)/.test(s)) { triad = 'dim'; seventh = 'm7b5'; }
  else if (/^(dim|°)/.test(s)) triad = 'dim';
  else if (/^(aug|\+)/.test(s)) triad = 'aug';
  else if (/^(min|m(?!aj)|-)/.test(s)) triad = 'min';
  else if (/^5$/.test(s)) triad = 'power';

  if (/sus2/.test(s)) triad = 'sus2';
  else if (/sus4?/.test(s) && !/sus2/.test(s)) triad = 'sus4';

  if (seventh === 'none') {
    if (/(maj|M|Δ)(7|9|11|13)/.test(s) || /^Δ$/.test(s)) seventh = 'maj7';
    else if (/(^|[^d\d])(7|9|11|13)/.test(s.replace(/add\d+/g, '').replace(/sus\d?/g, ''))) seventh = '7';
    else if (/(^|[^d\d])6/.test(s.replace(/add\d+/g, ''))) seventh = '6';
  }
  const stripped = s.replace(/^(maj7|M7|Δ|dim7|°7|m7b5|ø|min7b5|dim|°|aug|\+|min7|m7|-7|min|m|-|7|6|5)/, '');
  const extended = /9|11|13|add|b5|#5|b9|#9|#11|b13/.test(stripped) || /^(maj|M)(9|11|13)/.test(s) || /^m?(9|11|13)/.test(s);

  return {
    root: pitchClass(letter, acc),
    triad,
    seventh,
    suffix: s,
    extended,
    bass: bassLetter ? pitchClass(bassLetter, bassAcc) : undefined,
  };
}

export function isChord(text: string): boolean {
  return parseChord(text) !== null;
}

export function noteName(pc: number, useFlats: boolean): string {
  const i = ((pc % 12) + 12) % 12;
  return (useFlats ? FLAT_NAMES : SHARP_NAMES)[i];
}

/** Suffix for a chord rebuilt from its triad/seventh (used by derived arrangements). */
export function basicSuffix(triad: Triad, seventh: Seventh): string {
  if (seventh === 'dim7') return 'dim7';
  if (seventh === 'm7b5') return 'm7b5';
  const t = { maj: '', min: 'm', dim: 'dim', aug: 'aug', sus2: 'sus2', sus4: 'sus4', power: '5' }[triad];
  if (seventh === 'none') return t;
  if (seventh === '6') return t === 'm' ? 'm6' : t === '' ? '6' : t;
  if (seventh === 'maj7') return t === 'm' ? 'mMaj7' : 'maj7';
  // dominant / minor seventh
  if (triad === 'sus4') return '7sus4';
  if (triad === 'sus2' || triad === 'power' || triad === 'aug' || triad === 'dim') return t;
  return t + '7';
}

export function formatChord(c: Chord, useFlats: boolean, naming: ChordNaming = 'letters'): string {
  const n = (pc: number) => (naming === 'solfege' ? noteLetterToSolfege(noteName(pc, useFlats)) : noteName(pc, useFlats));
  return n(c.root) + c.suffix + (c.bass !== undefined ? '/' + n(c.bass) : '');
}

export function transposeChord(c: Chord, semitones: number): Chord {
  const shift = (pc: number) => (((pc + semitones) % 12) + 12) % 12;
  return { ...c, root: shift(c.root), bass: c.bass === undefined ? undefined : shift(c.bass) };
}

/** Is the triad "minor-ish" for key and diatonic analysis? */
export function isMinorQuality(c: Chord): boolean {
  return c.triad === 'min';
}

// Offline "songs you can already play" and online discovery ranking share one scorer.
import { parseChord, Chord, formatChord } from './theory/chord';
import { Key, detectKey, keyName, romanOf } from './theory/key';
import { toSimple } from './theory/arrangement';

export interface Profile { chords: Set<string>; key: Key; grams: Set<string> }

export function profile(chordNames: string[]): Profile {
  const parsed = chordNames.map((n) => parseChord(n)).filter((c): c is Chord => !!c).map(toSimple);
  const key = detectKey(parsed);
  const names = parsed.map((c) => formatChord(c, false));
  const romans = parsed.map((c) => romanOf(c, key)).filter((r, i, a) => i === 0 || r !== a[i - 1]);
  const grams = new Set<string>();
  for (let i = 0; i + 2 < romans.length; i++) grams.add(romans.slice(i, i + 3).join('–'));
  return { chords: new Set(names), key, grams };
}

export interface MatchResult { score: number; reasons: string[]; shared: string[]; newChords: string[] }

function keyRelation(a: Key, b: Key): 'same' | 'related' | null {
  if (a.tonic === b.tonic && a.mode === b.mode) return 'same';
  const major = (k: Key) => (k.mode === 'major' ? k.tonic : (k.tonic + 3) % 12);
  const d = (major(a) - major(b) + 12) % 12;
  return d === 0 || d === 5 || d === 7 ? 'related' : null;
}

/** How well `other` pairs with `current`, from 0 to 1, with plain-language reasons. */
export function compare(current: Profile, other: Profile): MatchResult {
  const shared = [...other.chords].filter((c) => current.chords.has(c));
  const newChords = [...other.chords].filter((c) => !current.chords.has(c));
  const coverage = other.chords.size ? shared.length / other.chords.size : 0;
  const rel = keyRelation(current.key, other.key);
  const sharedGrams = [...other.grams].filter((g) => current.grams.has(g));
  const prog = Math.min(1, sharedGrams.length / 2);
  const score = coverage * 0.6 + (rel === 'same' ? 0.2 : rel === 'related' ? 0.1 : 0) + prog * 0.2;

  const reasons: string[] = [];
  if (newChords.length === 0 && shared.length) reasons.push('Uses only chords from this song');
  else if (shared.length) reasons.push(`Shares ${shared.length} of ${other.chords.size} chords`);
  if (rel === 'same') reasons.push(`Same key (${keyName(other.key)})`);
  else if (rel === 'related') reasons.push(`Related key (${keyName(other.key)})`);
  if (sharedGrams.length) reasons.push(`Same progression (${sharedGrams[0]})`);
  return { score, reasons, shared, newChords };
}

/** Rank candidates; drop weak matches. */
export function rank<T>(current: Profile, items: { item: T; profile: Profile }[], min = 0.3) {
  return items
    .map(({ item, profile: p }) => ({ item, ...compare(current, p) }))
    .filter((r) => r.score >= min)
    .sort((a, b) => b.score - a.score);
}

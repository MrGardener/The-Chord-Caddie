// Finding songs that are the same song saved twice (re-imports, the same page photographed twice).
//
// Lyrics carry the comparison. Each song is reduced to the set of its word 3-grams ("shingles") after
// lowercasing and stripping accents, punctuation, section headers, chord lines and repeat marks.
// Two numbers come out of two shingle sets A and B:
//   jaccard     = |A∩B| / |A∪B|            (same text, same length)
//   containment = |A∩B| / min(|A|, |B|)     (the shorter song sits inside the longer one)
// The lyric score is the larger of the two, so a copy saved with only some of the verses still scores
// high. Containment is only trusted when the shorter song has at least MIN_CONTAINED shingles, so a
// shared chorus line between two different hymns cannot make a short song look contained.
// The title helps (same title + similar lyrics gets a small boost) and the chord sequence breaks ties.
// Chords are compared as steps between roots, so a transposed copy is still the same song.
// Songs with almost no lyrics (chord-only charts) compare by title plus chord sequence.
import type { Song } from './song';
import { parseChord } from './theory/chord';

export const DUPLICATE_THRESHOLD = 0.8;
const SHINGLE = 3;
const MIN_CONTAINED = 12;
/** Fewer lyric words than this on either side and the songs count as chord-only. */
const MIN_WORDS = 8;

export interface DuplicateMatch { song: Song; score: number }
export interface DuplicatePair { a: Song; b: Song; score: number }

/** Lowercase, no accents, no punctuation, single spaces. */
export function normalizeText(s: string): string {
  return s
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Title without a leading songbook number ("13. Cristo Es La Peña" → "cristo es la pena"). */
export function normalizeTitle(s: string): string {
  return normalizeText(s.replace(/^\s*\d+\s*[.)\-:]\s*/, ''));
}

interface Features {
  title: string;
  words: number;
  shingles: Set<string>;
  chordSteps: number[];
}

function lyricWords(song: Song): string[] {
  const words: string[] = [];
  for (const l of song.lines) {
    if (l.kind !== 'lyric') continue;
    // "//" repeat marks and "(Coro)" references are not lyrics.
    const text = l.text.replace(/\/+/g, ' ').replace(/\(\s*coro\s*\)/gi, ' ');
    const n = normalizeText(text);
    if (n) words.push(...n.split(' '));
  }
  return words;
}

function chordSteps(song: Song): number[] {
  const roots: number[] = [];
  for (const l of song.lines) {
    for (const p of l.chords) {
      const c = parseChord(p.chord);
      if (c) roots.push(c.root);
    }
  }
  return roots.slice(1).map((r, i) => (r - roots[i] + 12) % 12);
}

function featuresOf(song: Song): Features {
  const w = lyricWords(song);
  const shingles = new Set<string>();
  if (w.length >= SHINGLE) for (let i = 0; i + SHINGLE <= w.length; i++) shingles.add(w.slice(i, i + SHINGLE).join(' '));
  return { title: normalizeTitle(song.title), words: w.length, shingles, chordSteps: chordSteps(song) };
}

function overlap<T>(a: Set<T>, b: Set<T>): number {
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  let n = 0;
  for (const x of small) if (big.has(x)) n++;
  return n;
}

function titleSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const ta = new Set(a.split(' '));
  const tb = new Set(b.split(' '));
  const inter = overlap(ta, tb);
  return inter / (ta.size + tb.size - inter);
}

/** Similarity of chord progressions, ignoring the key. 0..1. */
function chordSimilarity(a: number[], b: number[]): number {
  if (a.length < 3 || b.length < 3) return a.length === b.length && a.every((x, i) => x === b[i]) && a.length > 0 ? 1 : 0;
  const grams = (s: number[]) => {
    const g = new Set<string>();
    for (let i = 0; i + 3 <= s.length; i++) g.add(s.slice(i, i + 3).join(','));
    return g;
  };
  const ga = grams(a);
  const gb = grams(b);
  const inter = overlap(ga, gb);
  return inter / Math.min(ga.size, gb.size);
}

function scoreFeatures(a: Features, b: Features): number {
  const title = titleSimilarity(a.title, b.title);
  const chords = chordSimilarity(a.chordSteps, b.chordSteps);

  if (a.words < MIN_WORDS && b.words < MIN_WORDS) {
    // Chord-only charts: nothing to read, so the title and the progression decide.
    if (!a.title || a.title === 'untitled song') return 0;
    return Math.min(1, 0.55 * title + 0.45 * chords);
  }
  if (a.shingles.size === 0 || b.shingles.size === 0) return 0;

  const inter = overlap(a.shingles, b.shingles);
  const jaccard = inter / (a.shingles.size + b.shingles.size - inter);
  const shorter = Math.min(a.shingles.size, b.shingles.size);
  const containment = shorter >= MIN_CONTAINED ? inter / shorter : 0;
  let score = Math.max(jaccard, containment);
  if (score >= 0.5) {
    if (title >= 0.99) score += 0.1;
    if (score >= 0.6) score += 0.05 * chords;
  }
  return Math.min(1, score);
}

/** How alike two songs are, 0 (nothing in common) to 1 (the same song). */
export function similarity(a: Song, b: Song): number {
  return scoreFeatures(featuresOf(a), featuresOf(b));
}

/** Saved songs that look like `song`, best match first. The song itself (same id) is never a match. */
export function findDuplicates(song: Song, library: Song[], threshold = DUPLICATE_THRESHOLD): DuplicateMatch[] {
  const f = featuresOf(song);
  const out: DuplicateMatch[] = [];
  for (const other of library) {
    if (other.id === song.id) continue;
    const score = scoreFeatures(f, featuresOf(other));
    if (score >= threshold) out.push({ song: other, score });
  }
  return out.sort((x, y) => y.score - x.score);
}

/** Stable key for a pair of songs, used to remember "not a duplicate". */
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Every pair of songs at or above the threshold, best first. Features are computed once per song. */
export function duplicatePairs(library: Song[], threshold = DUPLICATE_THRESHOLD): DuplicatePair[] {
  const feats = library.map(featuresOf);
  // Inverted index over shingles: only songs sharing at least one shingle can be lyric duplicates.
  const index = new Map<string, number[]>();
  feats.forEach((f, i) => f.shingles.forEach((s) => {
    const l = index.get(s);
    if (l) l.push(i); else index.set(s, [i]);
  }));
  const out: DuplicatePair[] = [];
  for (let i = 0; i < library.length; i++) {
    const cands = new Set<number>();
    feats[i].shingles.forEach((s) => index.get(s)!.forEach((j) => { if (j > i) cands.add(j); }));
    // Chord-only songs have no shingles: compare them with each other.
    if (feats[i].words < MIN_WORDS) for (let j = i + 1; j < library.length; j++) if (feats[j].words < MIN_WORDS) cands.add(j);
    for (const j of cands) {
      const score = scoreFeatures(feats[i], feats[j]);
      if (score >= threshold) out.push({ a: library[i], b: library[j], score });
    }
  }
  return out.sort((x, y) => y.score - x.score);
}

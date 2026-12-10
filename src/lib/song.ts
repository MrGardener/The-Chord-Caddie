// Song model and the pure view pipeline: baseline → arrangement → starting chord / transpose → spelling.
import type { Line } from './parse/chart';
import { Chord, ChordNaming, parseChord, formatChord, transposeChord, chordNameAs } from './theory/chord';
import { Key, StartMode, Substitution, detectKey, keyUsesFlats, applyStartChord } from './theory/key';
import { Arrangement, arrange } from './theory/arrangement';
import type { StrumPrefs } from './strum';

export interface SongPrefs {
  arrangement: Arrangement;
  transpose: number; // semitones, used when no starting chord is chosen
  startChord?: string;
  startMode: StartMode;
  /** Strumming: song pattern, tempo and per-section overrides (keyed by section key). */
  strum?: StrumPrefs;
  /** What the owner sang for "Find my key" (midi notes), and how far the song was moved at the time. */
  voice?: { low: number; high: number; shift: number };
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  sourceUrl?: string;
  /** Your own labels, for example "Sunday" or "Easy". */
  tags?: string[];
  /** Songbook or source name, and the song's number in it. */
  book?: string;
  number?: number;
  genre?: string;
  album?: string;
  year?: number;
  /** Starred by the owner; favorites are listed first. */
  favorite?: boolean;
  /** Set when the song was added from the built-in catalog (the catalog song's id). */
  catalogId?: string;
  /** Filled in by the online lookup. */
  artworkUrl?: string;
  previewUrl?: string;
  links?: { label: string; url: string }[];
  createdAt: number;
  updatedAt: number;
  lines: Line[];
  prefs: SongPrefs;
}

export const DEFAULT_PREFS: SongPrefs = { arrangement: 'normal', transpose: 0, startMode: 'shift' };

export function newSong(data: { title?: string; artist?: string; sourceUrl?: string; book?: string; number?: number; lines: Line[] }): Song {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    title: data.title?.trim() || 'Untitled song',
    artist: data.artist?.trim() || '',
    sourceUrl: data.sourceUrl,
    ...(data.book?.trim() ? { book: data.book.trim() } : {}),
    ...(data.number !== undefined ? { number: data.number } : {}),
    createdAt: now,
    updatedAt: now,
    lines: data.lines,
    prefs: { ...DEFAULT_PREFS },
  };
}

/** Chords of the song in order, parsed (unparseable names are skipped). */
export function baselineChords(song: Pick<Song, 'lines'>): Chord[] {
  return song.lines.flatMap((l) => l.chords.map((c) => parseChord(c.chord))).filter((c): c is Chord => c !== null);
}

export function originalKey(song: Pick<Song, 'lines'>): Key {
  return detectKey(baselineChords(song));
}

export interface SongView {
  /** Display name for every placement, indexed [lineIndex][chordIndex]. */
  names: string[][];
  key: Key;
  originalKey: Key;
  substitutions: Substitution[];
  /** Distinct chord names in order of first appearance, in the display naming. */
  used: string[];
  /** The same chords in letter names (for diagram lookups), parallel to `used`. */
  usedLetters: string[];
}

export interface ViewOptions { naming?: ChordNaming }

export function viewSong(song: Pick<Song, 'lines' | 'prefs'>, opts: ViewOptions = {}): SongView {
  const naming = opts.naming ?? 'letters';
  const { prefs } = song;
  const okey = originalKey(song);
  const flat: { li: number; ci: number; chord: Chord | null; raw: string }[] = [];
  song.lines.forEach((l, li) => l.chords.forEach((p, ci) => flat.push({ li, ci, raw: p.chord, chord: parseChord(p.chord) })));

  const parsed = flat.filter((f) => f.chord).map((f) => arrange(f.chord!, prefs.arrangement, okey));
  let out = parsed;
  let key = okey;
  let substitutions: Substitution[] = [];
  const start = prefs.startChord ? parseChord(prefs.startChord) : null;
  if (start && parsed.length) {
    const r = applyStartChord(parsed, start, okey, prefs.startMode);
    out = r.chords; key = r.key; substitutions = r.substitutions;
  } else if (prefs.transpose) {
    out = parsed.map((c) => transposeChord(c, prefs.transpose));
    key = { tonic: (okey.tonic + prefs.transpose + 120) % 12, mode: okey.mode };
  }

  const flats = keyUsesFlats(key);
  const names: string[][] = song.lines.map((l) => l.chords.map((c) => chordNameAs(c.chord, naming)));
  const letterNames: string[][] = song.lines.map((l) => l.chords.map((c) => c.chord));
  let k = 0;
  for (const f of flat) {
    if (!f.chord) continue;
    const c = out[k++];
    names[f.li][f.ci] = formatChord(c, flats, naming);
    letterNames[f.li][f.ci] = formatChord(c, flats);
  }
  const used: string[] = [];
  const usedLetters: string[] = [];
  letterNames.forEach((row, li) => row.forEach((n, ci) => {
    if (!usedLetters.includes(n)) { usedLetters.push(n); used.push(names[li][ci]); }
  }));
  return { names, key, originalKey: okey, substitutions, used, usedLetters };
}

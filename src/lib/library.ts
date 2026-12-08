// Pure helpers for the song list: search, grouping, labels. No React in here.
import type { Song } from './song';
import { baselineChords, originalKey } from './song';
import { canonicalChordName } from './theory/chord';
import { keyName } from './theory/key';

export type GroupBy = 'az' | 'artist' | 'genre' | 'label' | 'book' | 'recent' | 'key';

export const GROUP_LABELS: { id: GroupBy; label: string }[] = [
  { id: 'az', label: 'A–Z' },
  { id: 'artist', label: 'Artist' },
  { id: 'genre', label: 'Genre' },
  { id: 'label', label: 'Label' },
  { id: 'book', label: 'Songbook' },
  { id: 'recent', label: 'Recently added' },
  { id: 'key', label: 'Key' },
];

/** Lower case, no accents, punctuation turned into spaces, one space between words. */
export function normalize(text: string): string {
  return mapped(text).s.replace(/\s+/g, ' ').trim();
}

/** Like normalize, but keeps one output character per input character so matches can be located. */
function mapped(text: string): { s: string; map: number[] } {
  let s = '';
  const map: number[] = [];
  let i = 0;
  for (const ch of text) {
    const base = ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const out = /^[\p{L}\p{N}]+$/u.test(base) ? base : base === '' ? '' : ' ';
    for (const c of out) { s += c; map.push(i); }
    i += ch.length;
  }
  return { s, map };
}

/** Starred songs first; everything else keeps its order. */
export function favoritesFirst<T>(items: T[], songOf: (x: T) => Song = (x) => x as unknown as Song): T[] {
  return [...items.filter((x) => songOf(x).favorite), ...items.filter((x) => !songOf(x).favorite)];
}

const clean = (s: string | undefined): string => (s ?? '').trim();

// ---------- labels and other free-text values ----------

/** Add a label, ignoring case and accents so "Domingo" and "domingo" are one label. */
export function addTag(tags: string[] | undefined, raw: string): string[] {
  const t = raw.trim().replace(/\s+/g, ' ');
  const list = tags ?? [];
  if (!t || list.some((x) => normalize(x) === normalize(t))) return list;
  return [...list, t];
}

/** Every distinct value (first spelling wins), sorted for display. */
export function distinct(values: (string | undefined)[]): string[] {
  const seen = new Map<string, string>();
  for (const v of values) {
    const t = clean(v);
    if (t && !seen.has(normalize(t))) seen.set(normalize(t), t);
  }
  return [...seen.values()].sort((a, b) => normalize(a).localeCompare(normalize(b)));
}

export const allLabels = (songs: Song[]): string[] => distinct(songs.flatMap((s) => s.tags ?? []));
export const allGenres = (songs: Song[]): string[] => distinct(songs.map((s) => s.genre));
export const allBooks = (songs: Song[]): string[] => distinct(songs.map((s) => s.book));

export function hasLabel(song: Song, label: string): boolean {
  const n = normalize(label);
  return (song.tags ?? []).some((t) => normalize(t) === n);
}

/** "Himnario #13", "Himnario", "#13" or ''. */
export function bookText(song: Pick<Song, 'book' | 'number'>): string {
  const b = clean(song.book);
  const n = song.number !== undefined ? `#${song.number}` : '';
  return [b, n].filter(Boolean).join(' ');
}

// ---------- search ----------

export interface Snippet { before: string; match: string; after: string }
export interface Hit {
  song: Song;
  score: number;
  /** Short plain reasons, for example "Label: Sunday" or "Chord: Am". */
  via: string[];
  /** Set when the words were found in the lyrics. */
  snippet?: Snippet;
}

const SNIPPET_SIDE = 36;

function snippetOf(text: string, from: number, to: number): Snippet {
  const start = Math.max(0, from - SNIPPET_SIDE);
  const end = Math.min(text.length, to + SNIPPET_SIDE);
  return {
    before: (start > 0 ? '…' : '') + text.slice(start, from).trimStart(),
    match: text.slice(from, to),
    after: text.slice(to, end).trimEnd() + (end < text.length ? '…' : ''),
  };
}

function chordSet(song: Song): Set<string> {
  const out = new Set<string>();
  for (const l of song.lines) for (const c of l.chords) { const n = canonicalChordName(c.chord); if (n) out.add(n); }
  return out;
}

/** A typed chord such as "Lam" or "F#m". Capital first letter only, so lower-case words are never chords. */
function chordQuery(raw: string): string | null {
  return /^[A-Z]/.test(raw) ? canonicalChordName(raw) : null;
}

const wordStart = (hay: string, tok: string) => hay.startsWith(tok) || hay.includes(' ' + tok);

/** Score of one word against a field: word start counts more than the middle of a word. */
function fieldScore(hay: string, tok: string, weight: number): number {
  if (!hay) return 0;
  if (wordStart(hay, tok)) return weight;
  return hay.includes(tok) ? weight * 0.6 : 0;
}

export function searchSongs(songs: Song[], query: string): Hit[] {
  const raws = query.trim().split(/\s+/).filter(Boolean);
  if (!raws.length) return [];
  const chordQ = raws.length === 1 ? chordQuery(raws[0]) : null;
  const hits: Hit[] = [];

  for (const song of songs) {
    const title = normalize(song.title);
    const artist = normalize(song.artist);
    const tags = (song.tags ?? []).map(normalize);
    const book = normalize(song.book ?? '');
    const meta = normalize([song.genre, song.album, song.year].filter((x) => x !== undefined).join(' '));
    const lyricLines = song.lines.filter((l) => l.kind === 'lyric' || l.kind === 'text').map((l) => ({ text: l.text, ...mapped(l.text) }));
    const chords = chordQ ? chordSet(song) : null;

    let total = 0;
    const via = new Set<string>();
    let snippet: Snippet | undefined;
    let ok = true;

    for (const raw of raws) {
      const tok = normalize(raw);
      const hashNumber = /^#\d+$/.test(raw);
      const plainNumber = /^\d+$/.test(raw);
      let best = 0;
      let reason = '';
      const take = (score: number, why: string) => { if (score > best) { best = score; reason = why; } };

      if ((hashNumber || plainNumber) && song.number === Number(raw.replace('#', ''))) take(9, `Songbook number ${song.number}`);
      if (!hashNumber && tok) {
        take(fieldScore(title, tok, 10), 'Title');
        take(fieldScore(artist, tok, 5), 'Artist');
        take(fieldScore(book, tok, 6), 'Songbook');
        take(fieldScore(meta, tok, 3), 'Details');
        tags.forEach((t, i) => take(fieldScore(t, tok, 7), `Label: ${song.tags![i]}`));
      }
      if (chords && chordQ && raw === raws[0] && chords.has(chordQ)) take(3, `Chord: ${chordQ}`);
      if (!hashNumber && tok && best < 4) {
        // Lyrics are the weakest match; keep the first line that has the word.
        for (const l of lyricLines) {
          const at = l.s.indexOf(tok);
          if (at < 0) continue;
          if (best < 2) { best = 2; reason = 'Lyrics'; }
          if (!snippet && best <= 2) snippet = snippetOf(l.text, l.map[at], l.map[at + tok.length - 1] + 1);
          break;
        }
      }
      if (!best) { ok = false; break; }
      total += best;
      via.add(reason);
    }
    if (!ok) continue;
    // Only show a lyric snippet when the lyrics are why the song matched.
    const lyricOnly = via.has('Lyrics');
    hits.push({ song, score: total, via: [...via], ...(lyricOnly && snippet ? { snippet } : {}) });
  }
  hits.sort((a, b) => b.score - a.score || normalize(a.song.title).localeCompare(normalize(b.song.title)));
  return favoritesFirst(hits, (h) => h.song);
}

// ---------- grouping ----------

export interface Group { id: string; title: string; songs: Song[] }

const byTitle = (a: Song, b: Song) => normalize(a.title).localeCompare(normalize(b.title)) || a.createdAt - b.createdAt;

function byBookOrder(a: Song, b: Song) {
  const an = a.number ?? Infinity;
  const bn = b.number ?? Infinity;
  return an === bn ? byTitle(a, b) : an < bn ? -1 : 1;
}

/** Groups by a text value (several per song allowed); songs without one go last under `empty`. */
function groupByValues(songs: Song[], valuesOf: (s: Song) => string[], empty: string, order: (a: Song, b: Song) => number): Group[] {
  const map = new Map<string, Group>();
  const none: Song[] = [];
  for (const s of songs) {
    const values = valuesOf(s).map(clean).filter(Boolean);
    if (!values.length) { none.push(s); continue; }
    const seen = new Set<string>();
    for (const v of values) {
      const key = normalize(v);
      if (seen.has(key)) continue;
      seen.add(key);
      const g = map.get(key) ?? { id: key, title: v, songs: [] };
      g.songs.push(s);
      map.set(key, g);
    }
  }
  const groups = [...map.values()].sort((a, b) => normalize(a.title).localeCompare(normalize(b.title)));
  groups.forEach((g) => g.songs.sort(order));
  if (none.length) groups.push({ id: '', title: empty, songs: none.sort(order) });
  return groups;
}

function recentGroups(songs: Song[], now: number): Group[] {
  const day = 86_400_000;
  const buckets: { title: string; max: number }[] = [
    { title: 'Today', max: day },
    { title: 'This week', max: 7 * day },
    { title: 'This month', max: 30 * day },
    { title: 'Earlier', max: Infinity },
  ];
  const out: Group[] = buckets.map((b) => ({ id: b.title, title: b.title, songs: [] }));
  for (const s of [...songs].sort((a, b) => b.createdAt - a.createdAt)) {
    const age = now - s.createdAt;
    out[buckets.findIndex((b) => age < b.max)].songs.push(s);
  }
  return out.filter((g) => g.songs.length);
}

function keyGroups(songs: Song[]): Group[] {
  const map = new Map<string, { sort: number; group: Group }>();
  const none: Song[] = [];
  for (const s of songs) {
    if (!baselineChords(s).length) { none.push(s); continue; }
    const k = originalKey(s);
    const name = keyName(k);
    const e = map.get(name) ?? { sort: k.tonic * 2 + (k.mode === 'minor' ? 1 : 0), group: { id: name, title: name, songs: [] } };
    e.group.songs.push(s);
    map.set(name, e);
  }
  const groups = [...map.values()].sort((a, b) => a.sort - b.sort).map((e) => e.group);
  groups.forEach((g) => g.songs.sort(byTitle));
  if (none.length) groups.push({ id: '', title: 'No chords yet', songs: none.sort(byTitle) });
  return groups;
}

function azGroups(songs: Song[]): Group[] {
  const map = new Map<string, Song[]>();
  for (const s of songs) {
    const first = normalize(s.title).charAt(0).toUpperCase();
    const letter = /\p{L}/u.test(first) ? first : '#';
    map.set(letter, [...(map.get(letter) ?? []), s]);
  }
  const letters = [...map.keys()].sort((a, b) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)));
  return letters.map((l) => ({ id: l, title: l, songs: map.get(l)!.sort(byTitle) }));
}

export function groupSongs(songs: Song[], by: GroupBy, now: number = Date.now()): Group[] {
  return groupSongsPlain(songs, by, now).map((g) => ({ ...g, songs: favoritesFirst(g.songs) }));
}

function groupSongsPlain(songs: Song[], by: GroupBy, now: number): Group[] {
  switch (by) {
    case 'artist': return groupByValues(songs, (s) => [s.artist], 'No artist', byTitle);
    case 'genre': return groupByValues(songs, (s) => [s.genre ?? ''], 'No genre', byTitle);
    case 'label': return groupByValues(songs, (s) => s.tags ?? [], 'No label', byTitle);
    case 'book': return groupByValues(songs, (s) => [s.book ?? ''], 'No songbook', byBookOrder);
    case 'recent': return recentGroups(songs, now);
    case 'key': return keyGroups(songs);
    default: return azGroups(songs);
  }
}

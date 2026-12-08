// The built-in song catalog (public/catalog/en.json and es.json): loading, filtering and search.
// Not to be confused with catalog.ts, which holds the short "Find more songs" suggestions.
import type { Song } from './song';
import { newSong } from './song';
import { parseChart } from './parse/chart';
import { normalize } from './library';

export type CatalogLang = 'en' | 'es';
export type CatalogKind = 'hymn' | 'chorus' | 'song';

export interface CatalogSong {
  id: string;
  title: string;
  lang: CatalogLang;
  kind: CatalogKind;
  authors: { words?: string; music?: string; translator?: string };
  year?: number;
  rights: string;
  rightsNote: string;
  source: { name: string; url: string };
  chordsBy: 'source' | 'The Chord Caddie';
  tags?: string[];
  text: string;
}

export const CATALOG_LANGS: { id: CatalogLang; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'es', label: 'Español' },
];
export const CATALOG_KINDS: { id: CatalogKind; label: string }[] = [
  { id: 'hymn', label: 'Hymns' },
  { id: 'chorus', label: 'Choruses' },
  { id: 'song', label: 'Songs' },
];

const KINDS = new Set<string>(['hymn', 'chorus', 'song']);
const str = (x: unknown): string | undefined => (typeof x === 'string' && x.trim() ? x.trim() : undefined);

/** Reads one catalog file. Entries that are not usable are skipped, so one bad entry never hides the rest. */
export function parseCatalogFile(json: unknown, lang: CatalogLang): CatalogSong[] {
  const list = (json as { songs?: unknown } | null)?.songs;
  if (!Array.isArray(list)) return [];
  const out: CatalogSong[] = [];
  for (const raw of list as Record<string, unknown>[]) {
    const id = str(raw?.id);
    const title = str(raw?.title);
    const text = typeof raw?.text === 'string' ? raw.text : '';
    if (!id || !title || !text.trim()) continue;
    const a = (raw.authors ?? {}) as Record<string, unknown>;
    const src = (raw.source ?? {}) as Record<string, unknown>;
    out.push({
      id,
      title,
      lang: raw.lang === 'es' || raw.lang === 'en' ? raw.lang : lang,
      kind: KINDS.has(raw.kind as string) ? (raw.kind as CatalogKind) : 'song',
      authors: { words: str(a.words), music: str(a.music), translator: str(a.translator) },
      year: typeof raw.year === 'number' ? raw.year : undefined,
      rights: str(raw.rights) ?? '',
      rightsNote: str(raw.rightsNote) ?? '',
      source: { name: str(src.name) ?? '', url: str(src.url) ?? '' },
      chordsBy: raw.chordsBy === 'The Chord Caddie' ? 'The Chord Caddie' : 'source',
      tags: Array.isArray(raw.tags) ? raw.tags.filter((t): t is string => typeof t === 'string' && !!t.trim()) : undefined,
      text,
    });
  }
  return out;
}

export interface CatalogLoad { songs: CatalogSong[]; missing: CatalogLang[] }

export type Fetcher = (url: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

/** Fetches both language files. A file that is missing or broken is listed in `missing`. */
export async function loadCatalog(fetcher: Fetcher = (u) => fetch(u)): Promise<CatalogLoad> {
  const missing: CatalogLang[] = [];
  const songs: CatalogSong[] = [];
  await Promise.all(
    CATALOG_LANGS.map(async ({ id }) => {
      try {
        const res = await fetcher(`./catalog/${id}.json`);
        if (!res.ok) throw new Error(String(id));
        const list = parseCatalogFile(await res.json(), id);
        if (!list.length) missing.push(id);
        songs.push(...list);
      } catch {
        missing.push(id);
      }
    }),
  );
  songs.sort((a, b) => normalize(a.title).localeCompare(normalize(b.title)) || a.id.localeCompare(b.id));
  return { songs, missing };
}

export interface CatalogFilter { lang: CatalogLang | 'all'; kind: CatalogKind | 'all'; q: string }

/** First sung line, for the list. */
const firstLines = new WeakMap<CatalogSong, string>();
export function catalogFirstLine(c: CatalogSong): string {
  let f = firstLines.get(c);
  if (f === undefined) { f = parseChart(c.text).lines.find((l) => l.kind === 'lyric' && l.text.trim())?.text.trim() ?? ''; firstLines.set(c, f); }
  return f;
}

/** Only the words of the chart (no chord lines, no section headers), for searching. */
function wordsOf(c: CatalogSong): string {
  return parseChart(c.text).lines.filter((l) => l.kind === 'lyric' || l.kind === 'text').map((l) => l.text).join(' ');
}

const wordsCache = new WeakMap<CatalogSong, string>();
function searchText(c: CatalogSong): { title: string; rest: string } {
  let w = wordsCache.get(c);
  if (w === undefined) { w = normalize([wordsOf(c), c.authors.words, c.authors.music, c.authors.translator, ...(c.tags ?? [])].filter(Boolean).join(' ')); wordsCache.set(c, w); }
  return { title: normalize(c.title), rest: w };
}

/** Filters by language and kind, then by search words (title, words, authors, tags; accents ignored). Title matches come first. */
export function filterCatalog(all: CatalogSong[], f: CatalogFilter): CatalogSong[] {
  const pool = all.filter((c) => (f.lang === 'all' || c.lang === f.lang) && (f.kind === 'all' || c.kind === f.kind));
  const toks = normalize(f.q).split(' ').filter(Boolean);
  if (!toks.length) return pool;
  const scored: { c: CatalogSong; score: number }[] = [];
  for (const c of pool) {
    const { title, rest } = searchText(c);
    let score = 0;
    let ok = true;
    for (const t of toks) {
      if (title.startsWith(t) || title.includes(' ' + t)) score += 3;
      else if (title.includes(t)) score += 2;
      else if (rest.includes(t)) score += 1;
      else { ok = false; break; }
    }
    if (ok) scored.push({ c, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((x) => x.c); // stable: ties keep A–Z order
}

/** A–Z groups of catalog songs (already sorted by title). */
export function catalogGroups(list: CatalogSong[]): { letter: string; songs: CatalogSong[] }[] {
  const map = new Map<string, CatalogSong[]>();
  for (const c of list) {
    const f = normalize(c.title).charAt(0).toUpperCase();
    const letter = /\p{L}/u.test(f) ? f : '#';
    map.set(letter, [...(map.get(letter) ?? []), c]);
  }
  return [...map.keys()].sort((a, b) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b))).map((letter) => ({ letter, songs: map.get(letter)! }));
}

/** The saved song that came from this catalog entry, if any. */
export function findAdded(c: CatalogSong, mine: Song[]): Song | undefined {
  return mine.find((s) => s.catalogId === c.id);
}

/** A saved song for a catalog entry (it still goes through the duplicate check before it is stored). */
export function songFromCatalog(c: CatalogSong, opts: { favorite?: boolean } = {}): Song {
  const s = newSong({ title: c.title, artist: c.authors.words ?? c.authors.music ?? '', book: 'Catalog', sourceUrl: c.source.url || undefined, lines: parseChart(c.text).lines });
  return {
    ...s,
    catalogId: c.id,
    ...(c.tags?.length ? { tags: [...c.tags] } : {}),
    ...(c.year !== undefined ? { year: c.year } : {}),
    ...(opts.favorite ? { favorite: true } : {}),
  };
}

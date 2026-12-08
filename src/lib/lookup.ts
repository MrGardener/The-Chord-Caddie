// Online details for a song: Apple's iTunes Search first, then MusicBrainz. Only runs when the user asks.
import type { Song } from './song';
import { normalize } from './library';

export type LookupSource = 'itunes' | 'musicbrainz';
export type Confidence = 'high' | 'medium' | 'low';

export interface Candidate {
  source: LookupSource;
  title: string;
  artist: string;
  album?: string;
  year?: number;
  genre?: string;
  artworkUrl?: string;
  previewUrl?: string;
  /** Page where the song can be heard or looked up. */
  url?: string;
  /** 0 to 1, how well it matches the song. */
  score: number;
  confidence: Confidence;
}

export const SOURCE_LABELS: Record<LookupSource, string> = { itunes: 'Apple Music', musicbrainz: 'MusicBrainz' };

export interface LookupOptions {
  fetchFn?: typeof fetch;
  /** Replaceable for tests; defaults to a script-tag request. */
  jsonpFn?: (url: string, timeoutMs?: number) => Promise<unknown>;
  /** Stores to ask Apple Music. The owner's songs are Spanish, so US and Mexico. */
  countries?: string[];
  /** Pause before the MusicBrainz request (they allow one per second). */
  waitFn?: (ms: number) => Promise<void>;
  limit?: number;
}

const TIMEOUT_MS = 8000;

// ---- matching ----

const BAD_WORDS = /\b(karaoke|instrumental|in the style of|made famous|tribute|backing track|playback|originally performed|cover version|ringtone)\b/;

const words = (s: string) => normalize(s).split(' ').filter(Boolean);

/** Title without a songbook number such as "13." and without trailing "(Live)" style notes. */
export function cleanTitle(s: string): string {
  return normalize(s.replace(/^\s*\d+\s*[.)\-:]\s*/, ''));
}

function dice(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const setB = new Set(b);
  const common = new Set(a.filter((w) => setB.has(w))).size;
  return (2 * common) / (new Set(a).size + setB.size);
}

export function titleSimilarity(query: string, candidate: string): number {
  const q = cleanTitle(query);
  const c = cleanTitle(candidate);
  if (!q || !c) return 0;
  if (q === c) return 1;
  // "Title (Live)" or "Title - Remastered": the note in brackets or after a dash doesn't count against it.
  const stripped = cleanTitle(candidate.replace(/\s*[([].*?[)\]]/g, '').replace(/\s+-\s+.*$/, ''));
  if (stripped === q) return 0.95;
  if (c.startsWith(q + ' ') || q.startsWith(c + ' ')) return 0.8;
  return dice(q.split(' '), c.split(' ')) * 0.9;
}

export function artistSimilarity(query: string, candidate: string): number {
  const q = words(query);
  const c = words(candidate);
  if (!q.length || !c.length) return 0;
  if (q.join(' ') === c.join(' ')) return 1;
  const qs = new Set(q);
  const cs = new Set(c);
  if (q.every((w) => cs.has(w)) || c.every((w) => qs.has(w))) return 0.9;
  return dice(q, c);
}

export function confidenceOf(score: number): Confidence {
  return score >= 0.85 ? 'high' : score >= 0.6 ? 'medium' : 'low';
}

export function scoreCandidate(query: { title: string; artist?: string }, c: Pick<Candidate, 'title' | 'artist' | 'album'>): number {
  const t = titleSimilarity(query.title, c.title);
  let score = query.artist?.trim() ? 0.65 * t + 0.35 * artistSimilarity(query.artist, c.artist) : t;
  if (BAD_WORDS.test(normalize(`${c.title} ${c.artist} ${c.album ?? ''}`)) && !BAD_WORDS.test(normalize(query.title))) score -= 0.4;
  return Math.max(0, Math.min(1, score));
}

/** Best first; the same title and artist from two sources is kept once (Apple Music wins). */
export function rankCandidates(query: { title: string; artist?: string }, list: Omit<Candidate, 'score' | 'confidence'>[], min = 0.35): Candidate[] {
  const seen = new Set<string>();
  return list
    .map((c) => {
      const score = scoreCandidate(query, c);
      return { ...c, score, confidence: confidenceOf(score) };
    })
    .filter((c) => c.score >= min)
    .sort((a, b) => b.score - a.score)
    .filter((c) => {
      const key = `${cleanTitle(c.title)}|${normalize(c.artist)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

// ---- requests ----

const asString = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const yearOf = (v: unknown): number | undefined => {
  const m = typeof v === 'string' ? /^(\d{4})/.exec(v) : null;
  return m ? Number(m[1]) : undefined;
};
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Fetch JSON with a time limit. */
async function getJson(url: string, fetchFn: typeof fetch): Promise<unknown> {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timer = setTimeout(() => ctl?.abort(), TIMEOUT_MS);
  try {
    const res = await fetchFn(url, { signal: ctl?.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

let jsonpCounter = 0;

/** Script-tag request for servers that don't allow fetch from a web page. */
export function jsonp(url: string, timeoutMs = TIMEOUT_MS): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const name = `__chordCaddieJsonp${Date.now()}_${jsonpCounter++}`;
    const w = window as unknown as Record<string, unknown>;
    const script = document.createElement('script');
    const done = () => {
      clearTimeout(timer);
      delete w[name];
      script.remove();
    };
    const timer = setTimeout(() => { done(); reject(new Error('Timed out')); }, timeoutMs);
    w[name] = (data: unknown) => { done(); resolve(data); };
    script.onerror = () => { done(); reject(new Error('Script failed')); };
    script.src = `${url}${url.includes('?') ? '&' : '?'}callback=${name}`;
    document.head.appendChild(script);
  });
}

export function itunesUrl(term: string, country: string, limit = 10): string {
  return `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=${limit}&country=${country}`;
}

export function parseItunes(data: unknown): Omit<Candidate, 'score' | 'confidence'>[] {
  const results = isObj(data) && Array.isArray(data.results) ? data.results : [];
  const out: Omit<Candidate, 'score' | 'confidence'>[] = [];
  for (const r of results) {
    if (!isObj(r)) continue;
    const title = asString(r.trackName);
    if (!title) continue;
    const art = asString(r.artworkUrl100);
    out.push({
      source: 'itunes',
      title,
      artist: asString(r.artistName) ?? '',
      album: asString(r.collectionName),
      year: yearOf(r.releaseDate),
      genre: asString(r.primaryGenreName),
      artworkUrl: art?.replace('100x100bb', '300x300bb'),
      previewUrl: asString(r.previewUrl),
      url: asString(r.trackViewUrl),
    });
  }
  return out;
}

async function searchItunes(term: string, country: string, o: Required<Pick<LookupOptions, 'fetchFn' | 'limit'>> & LookupOptions) {
  const url = itunesUrl(term, country, o.limit);
  let data: unknown;
  try {
    data = await getJson(url, o.fetchFn);
  } catch {
    // Probably blocked for a web page; try a script-tag request instead.
    data = await (o.jsonpFn ?? jsonp)(url);
  }
  return parseItunes(data);
}

export function musicBrainzUrl(title: string, artist: string | undefined, limit = 10): string {
  const q = (s: string) => s.replace(/(["\\])/g, '\\$1');
  const query = `recording:"${q(title)}"${artist ? ` AND artist:"${q(artist)}"` : ''}`;
  return `https://musicbrainz.org/ws/2/recording?query=${encodeURIComponent(query)}&fmt=json&limit=${limit}`;
}

export function parseMusicBrainz(data: unknown): Omit<Candidate, 'score' | 'confidence'>[] {
  const recs = isObj(data) && Array.isArray(data.recordings) ? data.recordings : [];
  const out: Omit<Candidate, 'score' | 'confidence'>[] = [];
  for (const r of recs) {
    if (!isObj(r)) continue;
    const title = asString(r.title);
    if (!title) continue;
    const credit = Array.isArray(r['artist-credit']) ? r['artist-credit'][0] : undefined;
    const artist = isObj(credit) ? asString(credit.name) ?? (isObj(credit.artist) ? asString(credit.artist.name) : undefined) : undefined;
    const rel = Array.isArray(r.releases) ? r.releases[0] : undefined;
    const tags = Array.isArray(r.tags) ? r.tags.filter(isObj).sort((a, b) => Number(b.count ?? 0) - Number(a.count ?? 0)) : [];
    const tag = tags.length ? asString(tags[0].name) : undefined;
    const id = asString(r.id);
    out.push({
      source: 'musicbrainz',
      title,
      artist: artist ?? '',
      album: isObj(rel) ? asString(rel.title) : undefined,
      year: yearOf(r['first-release-date']),
      genre: tag ? tag.charAt(0).toUpperCase() + tag.slice(1) : undefined,
      url: id ? `https://musicbrainz.org/recording/${id}` : undefined,
    });
  }
  return out;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Searches Apple Music, then MusicBrainz if there isn't a good match yet. Returns up to `max` ranked candidates. */
export async function lookupSong(song: Pick<Song, 'title' | 'artist'>, opts: LookupOptions = {}, max = 5): Promise<Candidate[]> {
  const o = { ...opts, fetchFn: opts.fetchFn ?? ((...a: Parameters<typeof fetch>) => fetch(...a)), limit: opts.limit ?? 10 };
  const title = song.title.replace(/^\s*\d+\s*[.)\-:]\s*/, '').trim();
  const artist = song.artist.trim() || undefined;
  const query = { title, artist };
  const term = artist ? `${title} ${artist}` : title;
  const countries = opts.countries ?? ['US', 'MX'];

  const raw: Omit<Candidate, 'score' | 'confidence'>[] = [];
  let failures = 0;
  for (const country of countries) {
    try {
      raw.push(...(await searchItunes(term, country, o)));
    } catch {
      failures++;
    }
  }
  let ranked = rankCandidates(query, raw);

  if (!ranked.some((c) => c.score >= 0.75)) {
    try {
      await (opts.waitFn ?? sleep)(1000);
      const mb = parseMusicBrainz(await getJson(musicBrainzUrl(title, artist, o.limit), o.fetchFn));
      ranked = rankCandidates(query, [...raw, ...mb]);
    } catch {
      failures++;
    }
  }
  if (!ranked.length && failures >= countries.length + 1) throw new Error('Could not reach the music services.');
  return ranked.slice(0, max);
}

// ---- using a candidate ----

/** Fields of the song the form can fill; empty means not set. */
export interface DetailFields { artist: string; album: string; year: string; genre: string }

/** Fills empty fields from the candidate; with `replace` the candidate's values win. */
export function fillFields(cur: DetailFields, c: Candidate, replace: boolean): DetailFields {
  const pick = (have: string, add: string | undefined) => (add && (replace || !have.trim()) ? add : have);
  return {
    artist: pick(cur.artist, c.artist || undefined),
    album: pick(cur.album, c.album),
    year: pick(cur.year, c.year?.toString()),
    genre: pick(cur.genre, c.genre),
  };
}

export interface ExtraFields { artworkUrl?: string; previewUrl?: string; links?: { label: string; url: string }[] }

export function candidateLink(c: Candidate): { label: string; url: string } | undefined {
  return c.url ? { label: c.source === 'itunes' ? 'Listen on Apple Music' : 'MusicBrainz', url: c.url } : undefined;
}

/** Artwork, preview and links; kept values stay unless `replace`. Links are added once. */
export function fillExtras(cur: ExtraFields, c: Candidate, replace: boolean): ExtraFields {
  const link = candidateLink(c);
  const links = [...(cur.links ?? [])];
  if (link && !links.some((l) => l.url === link.url)) links.push(link);
  return {
    artworkUrl: (replace ? c.artworkUrl : undefined) ?? cur.artworkUrl ?? c.artworkUrl,
    previewUrl: (replace ? c.previewUrl : undefined) ?? cur.previewUrl ?? c.previewUrl,
    links: links.length ? links : undefined,
  };
}

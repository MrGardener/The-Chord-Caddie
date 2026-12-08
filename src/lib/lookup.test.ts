// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Candidate, fillExtras, fillFields, jsonp, lookupSong, musicBrainzUrl, parseItunes, parseMusicBrainz, rankCandidates } from './lookup';

const itunesBody = (results: object[]) => ({ resultCount: results.length, results });
const track = (o: object) => ({
  wrapperType: 'track', kind: 'song', trackName: 'Cuán Grande Es Él', artistName: 'Marcos Witt', collectionName: 'Adoración Total',
  primaryGenreName: 'Latin', releaseDate: '2003-05-06T07:00:00Z', artworkUrl100: 'https://is1.mzstatic.com/image/thumb/a/100x100bb.jpg',
  previewUrl: 'https://audio-ssl.itunes.apple.com/p.m4a', trackViewUrl: 'https://music.apple.com/us/album/x?i=1', ...o,
});
const mbBody = { recordings: [{
  id: 'abc-123', title: 'Cuán grande es Él', 'first-release-date': '1999-01-01',
  'artist-credit': [{ name: 'Coro Alabanza', artist: { name: 'Coro Alabanza' } }],
  releases: [{ title: 'Himnos' }], tags: [{ count: 1, name: 'worship' }, { count: 4, name: 'gospel' }],
}] };

const json = (body: unknown, ok = true) => Promise.resolve({ ok, status: ok ? 200 : 500, json: () => Promise.resolve(body) } as Response);
const noWait = async () => {};

afterEach(() => vi.restoreAllMocks());

describe('parsers', () => {
  it('reads iTunes results and upgrades artwork', () => {
    const [c] = parseItunes(itunesBody([track({})]));
    expect(c).toMatchObject({ source: 'itunes', title: 'Cuán Grande Es Él', album: 'Adoración Total', year: 2003, genre: 'Latin' });
    expect(c.artworkUrl).toContain('300x300bb');
  });
  it('ignores junk', () => {
    expect(parseItunes(null)).toEqual([]);
    expect(parseItunes({ results: [null, {}, 3] })).toEqual([]);
    expect(parseMusicBrainz({ recordings: 'x' })).toEqual([]);
  });
  it('reads MusicBrainz recordings with the top tag as genre', () => {
    const [c] = parseMusicBrainz(mbBody);
    expect(c).toMatchObject({ source: 'musicbrainz', artist: 'Coro Alabanza', album: 'Himnos', year: 1999, genre: 'Gospel', url: 'https://musicbrainz.org/recording/abc-123' });
  });
  it('builds a quoted Lucene query', () => {
    const u = decodeURIComponent(musicBrainzUrl('Sol', 'Ana "X"'));
    expect(u).toContain('recording:"Sol" AND artist:"Ana \\"X\\""');
  });
});

describe('ranking', () => {
  const base = { source: 'itunes' as const, album: undefined };
  it('prefers the exact title over karaoke versions', () => {
    const r = rankCandidates({ title: '13. Cuán grande es Él', artist: 'Marcos Witt' }, [
      { ...base, title: 'Cuan Grande Es El (Karaoke Version)', artist: 'Marcos Witt' },
      { ...base, title: 'Cuán Grande Es Él', artist: 'Marcos Witt' },
    ]);
    expect(r[0].title).toBe('Cuán Grande Es Él');
    expect(r[0].confidence).toBe('high');
    expect(r[1]?.confidence).not.toBe('high');
  });
  it('ignores accents and case, and drops unrelated songs', () => {
    const r = rankCandidates({ title: 'CRISTO ES LA PEÑA', artist: '' }, [
      { ...base, title: 'Cristo es la Pena', artist: 'X' },
      { ...base, title: 'Otra cosa distinta', artist: 'X' },
    ]);
    expect(r).toHaveLength(1);
    expect(r[0].score).toBe(1);
  });
  it('lets the artist break ties and merges duplicates', () => {
    const r = rankCandidates({ title: 'Grande', artist: 'Marcos Witt' }, [
      { ...base, title: 'Grande', artist: 'Otro' },
      { ...base, title: 'Grande', artist: 'Marcos Witt' },
      { source: 'musicbrainz', title: 'Grande', artist: 'Marcos Witt' },
    ]);
    expect(r.map((c) => c.artist)).toEqual(['Marcos Witt', 'Otro']);
    expect(r[0].source).toBe('itunes');
  });
});

describe('lookupSong', () => {
  it('asks both stores, and skips MusicBrainz after a good match', async () => {
    const fetchFn = vi.fn((url: string, _init?: unknown) => json(itunesBody(url.includes('country=MX') ? [track({ trackName: 'Cuán Grande Es Él (En Vivo)' })] : [track({})])));
    const r = await lookupSong({ title: '1. Cuán Grande Es Él', artist: 'Marcos Witt' }, { fetchFn: fetchFn as unknown as typeof fetch, waitFn: noWait });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(String(fetchFn.mock.calls[0][0])).toContain('term=Cu%C3%A1n%20Grande%20Es%20%C3%89l%20Marcos%20Witt');
    expect(r.length).toBe(2);
    expect(r[0].title).toBe('Cuán Grande Es Él');
  });
  it('searches by title only without an artist', async () => {
    const fetchFn = vi.fn((_u: string) => json(itunesBody([track({})])));
    await lookupSong({ title: 'Cuán Grande Es Él', artist: '' }, { fetchFn: fetchFn as unknown as typeof fetch, waitFn: noWait, countries: ['US'] });
    expect(String(fetchFn.mock.calls[0][0])).toContain('term=Cu%C3%A1n%20Grande%20Es%20%C3%89l&');
  });
  it('falls back to MusicBrainz when Apple Music finds nothing', async () => {
    const fetchFn = vi.fn((url: string) => json(url.includes('musicbrainz') ? mbBody : itunesBody([])));
    const wait = vi.fn((_ms: number) => Promise.resolve());
    const r = await lookupSong({ title: 'Cuán grande es Él', artist: '' }, { fetchFn: fetchFn as unknown as typeof fetch, waitFn: wait });
    expect(wait).toHaveBeenCalledWith(1000);
    expect(r[0].source).toBe('musicbrainz');
  });
  it('uses the script-tag fallback when fetch is blocked', async () => {
    const fetchFn = vi.fn((url: string) => (url.includes('itunes') ? Promise.reject(new TypeError('Failed to fetch')) : json(mbBody)));
    const jsonpFn = vi.fn(() => Promise.resolve(itunesBody([track({})])));
    const r = await lookupSong({ title: 'Cuán Grande Es Él', artist: 'Marcos Witt' }, { fetchFn: fetchFn as unknown as typeof fetch, jsonpFn, waitFn: noWait, countries: ['US'] });
    expect(jsonpFn).toHaveBeenCalledTimes(1);
    expect(r[0].source).toBe('itunes');
  });
  it('fails clearly when nothing can be reached', async () => {
    const fetchFn = vi.fn(() => Promise.reject(new TypeError('x')));
    const jsonpFn = vi.fn(() => Promise.reject(new Error('x')));
    await expect(lookupSong({ title: 'A', artist: '' }, { fetchFn: fetchFn as unknown as typeof fetch, jsonpFn, waitFn: noWait })).rejects.toThrow();
  });
});

describe('jsonp', () => {
  it('injects a script, resolves with the callback data and cleans up', async () => {
    let src = '';
    vi.spyOn(document.head, 'appendChild').mockImplementation((node) => { src = (node as HTMLScriptElement).src; return node; });
    const p = jsonp('https://itunes.apple.com/search?term=a');
    const name = /callback=([\w]+)/.exec(src)![1];
    (window as unknown as Record<string, (d: unknown) => void>)[name]({ results: [] });
    await expect(p).resolves.toEqual({ results: [] });
    expect((window as unknown as Record<string, unknown>)[name]).toBeUndefined();
  });
  it('times out', async () => {
    vi.spyOn(document.head, 'appendChild').mockImplementation((n) => n);
    await expect(jsonp('https://x.test/?a=1', 10)).rejects.toThrow('Timed out');
  });
});

describe('filling fields', () => {
  const cand: Candidate = {
    source: 'itunes', title: 'T', artist: 'Marcos Witt', album: 'Adoración', year: 2003, genre: 'Latin', score: 1, confidence: 'high',
    artworkUrl: 'https://a/300x300bb.jpg', previewUrl: 'https://a/p.m4a', url: 'https://music.apple.com/x',
  };
  it('only fills empty fields by default', () => {
    expect(fillFields({ artist: 'Mine', album: '', year: '', genre: 'Worship' }, cand, false))
      .toEqual({ artist: 'Mine', album: 'Adoración', year: '2003', genre: 'Worship' });
  });
  it('replaces when asked', () => {
    expect(fillFields({ artist: 'Mine', album: 'Old', year: '1990', genre: 'Worship' }, cand, true))
      .toEqual({ artist: 'Marcos Witt', album: 'Adoración', year: '2003', genre: 'Latin' });
  });
  it('keeps existing artwork and links, adds a new link once', () => {
    const cur = { artworkUrl: 'https://mine.jpg', links: [{ label: 'Chords', url: 'https://c' }] };
    const a = fillExtras(cur, cand, false);
    expect(a.artworkUrl).toBe('https://mine.jpg');
    expect(a.previewUrl).toBe(cand.previewUrl);
    expect(a.links).toEqual([{ label: 'Chords', url: 'https://c' }, { label: 'Listen on Apple Music', url: cand.url }]);
    expect(fillExtras(a, cand, false).links).toHaveLength(2);
    expect(fillExtras(cur, cand, true).artworkUrl).toBe(cand.artworkUrl);
  });
});

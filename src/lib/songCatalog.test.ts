import { describe, expect, it } from 'vitest';
import { CatalogSong, catalogGroups, filterCatalog, findAdded, loadCatalog, parseCatalogFile, songFromCatalog } from './songCatalog';
import { newSong } from './song';
import { importText } from './parse/importer';
import { FIXTURE_EN, FIXTURE_ES } from './songCatalog.fixture';

const fetcher = (files: Record<string, unknown>) => async (url: string) => {
  const name = url.replace('./catalog/', '').replace('.json', '');
  return name in files ? { ok: true, json: async () => files[name] } : { ok: false, json: async () => ({}) };
};

describe('song catalog', () => {
  it('loads both files, sorted by title', async () => {
    const r = await loadCatalog(fetcher({ en: FIXTURE_EN, es: FIXTURE_ES }));
    expect(r.missing).toEqual([]);
    expect(r.songs.map((s) => s.id)).toEqual(['es-cancion-paz', 'en-green-hills', 'en-small-light']);
  });

  it('reports a missing or broken file and still serves the other', async () => {
    const r = await loadCatalog(fetcher({ en: FIXTURE_EN }));
    expect(r.missing).toEqual(['es']);
    expect(r.songs).toHaveLength(2);
    const none = await loadCatalog(async () => { throw new Error('offline'); });
    expect(none.songs).toEqual([]);
    expect(none.missing.sort()).toEqual(['en', 'es']);
  });

  it('skips unusable entries', () => {
    expect(parseCatalogFile({ songs: [{ id: 'x' }, null, { id: 'y', title: 'Y', text: '' }] }, 'en')).toEqual([]);
    expect(parseCatalogFile('nope', 'en')).toEqual([]);
  });

  const all = [...parseCatalogFile(FIXTURE_EN, 'en'), ...parseCatalogFile(FIXTURE_ES, 'es')];

  it('filters by language and kind', () => {
    const f = (lang: 'en' | 'es' | 'all', kind: 'hymn' | 'chorus' | 'song' | 'all') => filterCatalog(all, { lang, kind, q: '' }).map((c) => c.id);
    expect(f('es', 'all')).toEqual(['es-cancion-paz']);
    expect(f('en', 'chorus')).toEqual(['en-small-light']);
    expect(f('all', 'hymn')).toEqual(['en-green-hills']);
    expect(f('all', 'all')).toHaveLength(3);
  });

  it('searches title, words, authors and tags without caring about accents', () => {
    const q = (s: string) => filterCatalog(all, { lang: 'all', kind: 'all', q: s }).map((c) => c.id);
    expect(q('cancion')).toEqual(['es-cancion-paz']);
    expect(q('camino luz')).toEqual(['es-cancion-paz']);
    expect(q('perez')).toEqual(['es-cancion-paz']);
    expect(q('easter')).toEqual(['en-green-hills']);
    expect(q('composer')).toEqual(['en-green-hills']);
    expect(q('light')).toEqual(['en-small-light']);
    expect(q('zzz')).toEqual([]);
  });

  it('groups A to Z', () => {
    expect(catalogGroups(all.slice().sort((a, b) => a.title.localeCompare(b.title))).map((g) => g.letter)).toEqual(['C', 'G', 'S']);
  });

  it('builds a saved song from a catalog entry', () => {
    const c = all.find((x) => x.id === 'en-green-hills')!;
    const s = songFromCatalog(c, { favorite: true });
    expect(s).toMatchObject({ title: 'Green Hills', artist: 'A. Writer', book: 'Catalog', catalogId: 'en-green-hills', tags: ['Easter'], year: 1850, favorite: true });
    expect(s.lines.some((l) => l.chords.length > 0)).toBe(true);
    expect(songFromCatalog(c).favorite).toBeUndefined();
  });

  it('matches already added songs by catalog id', () => {
    const c = all[0] as CatalogSong;
    const mine = [newSong({ title: c.title, lines: [] }), { ...newSong({ title: 'Other', lines: [] }), catalogId: c.id }];
    expect(findAdded(c, mine)?.title).toBe('Other');
    expect(findAdded(all[1], mine)).toBeUndefined();
  });

  it('every fixture chart parses with a detected key', () => {
    for (const c of all) expect(importText(c.text).lines.some((l) => l.chords.length)).toBe(true);
  });
});

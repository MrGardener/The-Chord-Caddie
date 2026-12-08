import { describe, expect, it } from 'vitest';
import type { Song } from './song';
import { newSong } from './song';
import { parseChart } from './parse/chart';
import { favoritesFirst, addTag, allLabels, groupSongs, hasLabel, normalize, searchSongs } from './library';

function song(title: string, extra: Partial<Song> = {}, chart = 'Sol    Do\nLa luz de la mañana'): Song {
  return { ...newSong({ title, lines: parseChart(chart).lines }), ...extra };
}

const names = (gs: { title: string; songs: Song[] }[]) => gs.map((g) => `${g.title}:${g.songs.map((s) => s.title).join(',')}`);

describe('normalize', () => {
  it('ignores accents, case and punctuation', () => {
    expect(normalize('¡Cuán Grande Es Él!')).toBe('cuan grande es el');
    expect(normalize('  Sol--Do,  Re ')).toBe('sol do re');
  });
});

describe('searchSongs', () => {
  const grande = song('Cuán Grande Es Él', { artist: 'Himno', book: 'Himnario', number: 13, tags: ['Domingo'] });
  const peña = song('Cristo Es La Peña', { book: 'Himnario', number: 130 }, 'Lam    Mi\nRoca firme en la tormenta');
  const other = song('Otra canción', { tags: ['Navidad'], genre: 'Pop' }, 'Fam#   Do\nLa estrella brilla');
  const all = [grande, peña, other];

  it('finds a title without accents', () => {
    expect(searchSongs(all, 'cuan grande').map((h) => h.song.title)).toEqual(['Cuán Grande Es Él']);
    expect(searchSongs(all, 'CANCION')[0].song.title).toBe('Otra canción');
  });

  it('finds songs by songbook number with or without #', () => {
    expect(searchSongs(all, '#13').map((h) => h.song.number)).toEqual([13]);
    expect(searchSongs(all, '13').map((h) => h.song.number)[0]).toBe(13);
    expect(searchSongs(all, 'himnario 13')[0].song.title).toBe('Cuán Grande Es Él');
    expect(searchSongs(all, 'himnario #13')).toHaveLength(1);
  });

  it('finds songs by label, artist and genre', () => {
    expect(searchSongs(all, 'domingo')[0].via[0]).toBe('Label: Domingo');
    expect(searchSongs(all, 'himno')[0].song.title).toBe('Cuán Grande Es Él');
    expect(searchSongs(all, 'pop')[0].song.title).toBe('Otra canción');
  });

  it('finds songs by chord in solfège or letters', () => {
    expect(searchSongs(all, 'Lam').map((h) => h.song.title)).toContain('Cristo Es La Peña');
    expect(searchSongs(all, 'Am').map((h) => h.song.title)).toContain('Cristo Es La Peña');
    const f = searchSongs(all, 'F#m').map((h) => h.song.title);
    expect(f).toContain('Otra canción');
    expect(f).not.toContain('Cristo Es La Peña');
    expect(searchSongs(all, 'Lam').find((h) => h.song.title === 'Cristo Es La Peña')!.via).toContain('Chord: Am');
  });

  it('shows a snippet for lyric matches only', () => {
    const [hit] = searchSongs(all, 'tormenta');
    expect(hit.song.title).toBe('Cristo Es La Peña');
    expect(hit.snippet).toEqual({ before: 'Roca firme en la ', match: 'tormenta', after: '' });
    expect(searchSongs(all, 'cuan')[0].snippet).toBeUndefined();
  });

  it('keeps the original accents in the snippet', () => {
    const [hit] = searchSongs(all, 'mañana');
    expect(hit.snippet?.match).toBe('mañana');
    expect(searchSongs(all, 'manana')[0].snippet?.match).toBe('mañana');
  });

  it('needs every word to match and returns nothing for no match', () => {
    expect(searchSongs(all, 'grande navidad')).toEqual([]);
    expect(searchSongs(all, '   ')).toEqual([]);
  });

  it('puts title matches above lyric matches', () => {
    const a = song('Estrella', {}, 'Sol\nuna luz');
    const b = song('Luz del mundo', {}, 'Sol\nbrilla');
    expect(searchSongs([a, b], 'luz').map((h) => h.song.title)).toEqual(['Luz del mundo', 'Estrella']);
  });
});

describe('groupSongs', () => {
  const a = song('Álamo', { artist: 'Zeta', tags: ['Domingo', 'Fácil'], genre: 'Folk', book: 'Himnario', number: 10 });
  const b = song('Barca', { artist: 'zeta', tags: ['domingo'], book: 'Himnario', number: 2 });
  const c = song('Cielo', { book: 'Himnario' });
  const d = song('Dios es fiel', { artist: 'Ana', genre: 'Pop' }, 'Re    La\nfiel');
  const e = song('1000 gracias');
  const all = [a, b, c, d, e];

  it('A–Z ignores accents and puts non-letters last', () => {
    expect(names(groupSongs(all, 'az'))).toEqual(['A:Álamo', 'B:Barca', 'C:Cielo', 'D:Dios es fiel', '#:1000 gracias']);
  });

  it('groups by artist, merging case, with "No artist" last', () => {
    expect(names(groupSongs(all, 'artist'))).toEqual(['Ana:Dios es fiel', 'Zeta:Álamo,Barca', 'No artist:1000 gracias,Cielo']);
  });

  it('shows a song under each of its labels', () => {
    expect(names(groupSongs(all, 'label'))).toEqual(['Domingo:Álamo,Barca', 'Fácil:Álamo', 'No label:1000 gracias,Cielo,Dios es fiel']);
  });

  it('groups by genre with an empty group last', () => {
    expect(names(groupSongs(all, 'genre'))).toEqual(['Folk:Álamo', 'Pop:Dios es fiel', 'No genre:1000 gracias,Barca,Cielo']);
  });

  it('orders a songbook by number, unnumbered songs last', () => {
    expect(names(groupSongs(all, 'book'))).toEqual(['Himnario:Barca,Álamo,Cielo', 'No songbook:1000 gracias,Dios es fiel']);
  });

  it('groups by recently added, newest first', () => {
    const now = 100 * 86_400_000;
    const new1 = song('Nueva', { createdAt: now - 1000 });
    const mid = song('Media', { createdAt: now - 3 * 86_400_000 });
    const old = song('Vieja', { createdAt: now - 60 * 86_400_000 });
    expect(names(groupSongs([old, mid, new1], 'recent', now))).toEqual(['Today:Nueva', 'This week:Media', 'Earlier:Vieja']);
  });

  it('groups by key and puts chordless songs last', () => {
    const g = groupSongs([song('Sin acordes', {}, 'solo letra'), song('Uno', {}, 'G   C\nhola'), song('Dos', {}, 'D   A\nhola')], 'key');
    expect(g.map((x) => x.title)).toEqual(['D', 'G', 'No chords yet']);
  });
});

describe('labels', () => {
  it('adds labels once, ignoring case and accents', () => {
    expect(addTag(['Fácil'], 'facil')).toEqual(['Fácil']);
    expect(addTag(undefined, '  Para  niños ')).toEqual(['Para niños']);
    expect(addTag(['A'], '   ')).toEqual(['A']);
  });
  it('lists distinct labels and tests membership', () => {
    const s = [song('x', { tags: ['Fácil', 'Domingo'] }), song('y', { tags: ['facil'] })];
    expect(allLabels(s)).toEqual(['Domingo', 'Fácil']);
    expect(hasLabel(s[1], 'FÁCIL')).toBe(true);
  });
});

describe('favorites', () => {
  it('lists favorites first and keeps the rest in order', () => {
    const list = [song('A'), song('B', { favorite: true }), song('C'), song('D', { favorite: true })];
    expect(favoritesFirst(list).map((s) => s.title)).toEqual(['B', 'D', 'A', 'C']);
  });

  it('puts favorites first inside every group', () => {
    const songs = [song('Apple'), song('Avocado', { favorite: true }), song('Apricot')];
    expect(names(groupSongs(songs, 'az'))).toEqual(['A:Avocado,Apple,Apricot']);
    const byArtist = [song('X', { artist: 'Ana' }), song('Y', { artist: 'Ana', favorite: true })];
    expect(names(groupSongs(byArtist, 'artist'))).toEqual(['Ana:Y,X']);
  });

  it('puts favorites first in search results', () => {
    const songs = [song('Luz del mundo'), song('Luz de vida', { favorite: true })];
    expect(searchSongs(songs, 'luz').map((h) => h.song.title)).toEqual(['Luz de vida', 'Luz del mundo']);
  });
});

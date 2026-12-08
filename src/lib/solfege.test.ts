// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseChord, chordNaming, canonicalChordName, chordNameAs, formatChord } from './theory/chord';
import { parseChart, chordTokens } from './parse/chart';
import { importText } from './parse/importer';
import { findSections, scrollStep } from './sections';
import { songToText } from './edit';
import { newSong, viewSong } from './song';

const root = (n: string) => parseChord(n)?.root;
const chordOf = (n: string) => { const c = parseChord(n); return c && [c.root, c.triad, c.seventh, c.bass]; };

describe('solfege chord names', () => {
  it('reads roots, accidentals and suffixes', () => {
    expect(['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'].map(root)).toEqual([0, 2, 4, 5, 7, 9, 11]);
    expect(['DO', 'RE', 'MI', 'FA', 'SOL', 'LA', 'SI'].map(root)).toEqual([0, 2, 4, 5, 7, 9, 11]);
    expect([root('Fa#'), root('Sib'), root('Sol#'), root('Reb')]).toEqual([6, 10, 8, 1]);
    expect(chordOf('Lam')).toEqual(chordOf('Am'));
    expect(chordOf('Mim7')).toEqual(chordOf('Em7'));
    expect(chordOf('Re7')).toEqual(chordOf('D7'));
    expect(chordOf('Dosus4')).toEqual(chordOf('Csus4'));
    expect(chordOf('Sisus4')).toEqual(chordOf('Bsus4'));
    expect(chordOf('Domaj7')).toEqual(chordOf('Cmaj7'));
    expect(chordOf('La9')).toEqual(chordOf('A9'));
    expect(parseChord('La9')!.extended).toBe(true);
    expect(chordOf('Sol#m7')).toEqual(chordOf('G#m7'));
  });

  it('reads slash bass in either naming', () => {
    expect(chordOf('Do/Mi')).toEqual(chordOf('C/E'));
    expect(chordOf('C/Mi')).toEqual(chordOf('C/E'));
    expect(chordOf('Do/E')).toEqual(chordOf('C/E'));
    expect(parseChord('Sol/Si')!.bass).toBe(11);
  });

  it('normalises superscript digits', () => {
    expect(parseChord('Re⁷')).toMatchObject({ root: 2, seventh: '7', suffix: '7' });
    expect(parseChord('Sol⁷')!.suffix).toBe('7');
    expect(parseChord('D⁷')!.suffix).toBe('7');
    expect(canonicalChordName('Mim⁷')).toBe('Em7');
  });

  it("reads the book's sharp-minor spelling", () => {
    expect(parseChord('Fam#')).toMatchObject({ root: 6, triad: 'min' });
    expect(parseChord('Dom#')).toMatchObject({ root: 1, triad: 'min' });
    expect(parseChord('Fam#7')).toMatchObject({ root: 6, triad: 'min', seventh: '7', suffix: 'm7' });
    expect(canonicalChordName('Fam#')).toBe('F#m');
    expect(chordOf('Fa#m')).toEqual(chordOf('Fam#'));
  });

  it('does not take words for chords', () => {
    for (const w of ['la', 'mi', 'sol', 'Dominar', 'Solo', 'Misa', 'Sino', 'Lado', 'Fabuloso', 'Rey']) expect(parseChord(w)).toBeNull();
  });

  it('keeps letter names working', () => {
    expect(chordOf('Am7')).toEqual([9, 'min', '7', undefined]);
    expect(chordOf('C/E')).toEqual([0, 'maj', 'none', 4]);
    expect(canonicalChordName('Bb')).toBe('Bb');
  });

  it('tells the naming', () => {
    expect(chordNaming('Lam')).toBe('solfege');
    expect(chordNaming('Do/Mi')).toBe('solfege');
    expect(chordNaming('Am')).toBe('letters');
    expect(chordNaming('G')).toBe('letters');
    expect(chordNaming('hola')).toBeNull();
  });

  it('writes chords in either naming', () => {
    const f = (n: string, flats: boolean, naming: 'letters' | 'solfege') => formatChord(parseChord(n)!, flats, naming);
    expect(f('Am', false, 'solfege')).toBe('Lam');
    expect(f('D7', false, 'solfege')).toBe('Re7');
    expect(f('F#m', false, 'solfege')).toBe('Fa#m');
    expect(f('Bb', true, 'solfege')).toBe('Sib');
    expect(f('G#m7', false, 'solfege')).toBe('Sol#m7');
    expect(f('Eb', true, 'solfege')).toBe('Mib');
    expect(f('C/E', false, 'solfege')).toBe('Do/Mi');
    expect(f('Dm', false, 'letters')).toBe('Dm');
    expect(chordNameAs('Bb', 'solfege')).toBe('Sib');
    expect(chordNameAs('Sib', 'letters')).toBe('Bb');
    for (const n of ['C', 'C#m', 'Eb', 'F#m7', 'Bbmaj7', 'G/B', 'Asus4', 'B7']) expect(chordNameAs(chordNameAs(n, 'solfege'), 'letters')).toBe(n);
  });
});

const BOOK = `12. Gracias Por El Camino
Sol          Do     Sol    Re7   Sol-Do-Sol
Mi corazón entona la canción
Mim7        La⁷           Re - Sol
La alegría está en el corazón (Coro)

(Coro)
Do - Fam#   Sol - Re — Sol
Canta con todo el corazón
// Eres mi respirar //
Do -Re — Sol-Re-
Y yo------------- te anhelo

Sol    Dom#
Segunda estrofa de la canción

(Coro)`;

describe('songbook charts', () => {
  it('reads chord lines with dashes and rejects lyric lines', () => {
    expect(chordTokens('Sol    Do    Sol   Re7   Sol-Do-Sol')!.map((t) => t.chord)).toEqual(['Sol', 'Do', 'Sol', 'Re7', 'Sol', 'Do', 'Sol']);
    expect(chordTokens('Sol - Re - Mim - Sim')!.map((t) => t.chord)).toEqual(['Sol', 'Re', 'Mim', 'Sim']);
    expect(chordTokens('Do -Re — Sol-Re-')!.map((t) => t.chord)).toEqual(['Do', 'Re', 'Sol', 'Re']);
    expect(chordTokens('Do- Re–Sol')!.map((t) => t.chord)).toEqual(['Do', 'Re', 'Sol']);
    expect(chordTokens('Sol (Re7) Do')!.map((t) => t.chord)).toEqual(['Sol', 'Re7', 'Do']);
    expect(chordTokens('Mi corazón entona la canción')).toBeNull();
    expect(chordTokens('La alegría está en el corazón')).toBeNull();
    expect(chordTokens('Si me dices que sí')).toBeNull();
    expect(chordTokens('// Eres mi respirar //')).toBeNull();
    expect(chordTokens('Y yo------------- te anhelo')).toBeNull();
  });

  it('parses a whole page: letters stored, solfege reported', () => {
    const r = parseChart(BOOK);
    expect(r.title).toBe('Gracias Por El Camino');
    expect(r.naming).toBe('solfege');
    const first = r.lines[0];
    expect(first.text).toBe('Mi corazón entona la canción');
    expect(first.chords.map((c) => c.chord)).toEqual(['G', 'C', 'G', 'D7', 'G', 'C', 'G']);
    expect(r.lines[1].chords.map((c) => c.chord)).toEqual(['Em7', 'A7', 'D', 'G']);
    expect(r.lines[1].text).toBe('La alegría está en el corazón');
    expect(r.lines[2]).toMatchObject({ kind: 'section', text: 'Coro' });
    expect(r.lines.map((l) => l.text)).toContain('// Eres mi respirar //');
    expect(r.lines.some((l) => l.text.includes('(Coro)') && l.kind === 'lyric')).toBe(false);
    const all = r.lines.flatMap((l) => l.chords.map((c) => c.chord));
    expect(all).toContain('F#m');
    expect(all).toContain('C#m');
  });

  it('writes letters in the display naming and reparses both', () => {
    const r = parseChart(BOOK);
    const text = songToText(r.lines, 'solfege');
    expect(text).toContain('Fa#m');
    expect(text).toContain('Re7');
    const back = parseChart(text);
    expect(back.lines.flatMap((l) => l.chords.map((c) => c.chord))).toEqual(r.lines.flatMap((l) => l.chords.map((c) => c.chord)));
    expect(songToText(r.lines, 'letters')).toContain('F#m');
    const song = newSong({ lines: r.lines });
    expect(viewSong(song, { naming: 'solfege' }).names[0]).toEqual(['Sol', 'Do', 'Sol', 'Re7', 'Sol', 'Do', 'Sol']);
    const v = viewSong(song, { naming: 'solfege' });
    expect(v.used.slice(0, 4)).toEqual(['Sol', 'Do', 'Re7', 'Mim7']);
    expect(v.usedLetters.slice(0, 4)).toEqual(['G', 'C', 'D7', 'Em7']);
    expect(viewSong(song).names[0][0]).toBe('G');
    const up = viewSong({ ...song, prefs: { ...song.prefs, transpose: 2 } }, { naming: 'solfege' });
    expect(up.names[0][0]).toBe('La');
  });

  it('import reports the naming', () => {
    expect(importText(BOOK).naming).toBe('solfege');
    expect(importText('G   C\nHello there\nD   G\nGoodbye').naming).toBe('letters');
  });
});

describe('chorus references', () => {
  it('a trailing (Coro) on a lyric line jumps to the first written-out chorus', () => {
    const chart = `(Coro)
Sol   Do
Cantemos juntos hoy

Verso uno aquí que sigue
Sol  Re
Segunda linea del verso (Coro)

Verso dos sin nombre`;
    const lines = parseChart(chart).lines;
    const s = findSections(lines);
    expect(s.map((x) => [x.name, x.hasBody, x.refTo])).toEqual([['Coro', true, undefined], ['Coro', false, 0]]);
    const ref = s[1];
    const jump = scrollStep(s, ref.start - 1, ref.start, null);
    expect(jump).toMatchObject({ kind: 'jump', toLine: s[0].start });
    if (jump.kind !== 'jump') throw new Error();
    expect(scrollStep(s, s[0].end - 1, s[0].end, jump.jump)).toMatchObject({ kind: 'return' });
  });

  it('a second standalone (Coro) with nothing under it is a reference, even before unlabelled verses', () => {
    const chart = `(Coro)
Cantemos juntos hoy
Y siempre

Primer verso

(Coro)

Segundo verso
Tercera linea

(Coro)`;
    const lines = parseChart(chart).lines;
    const s = findSections(lines);
    expect(s.map((x) => x.refTo)).toEqual([undefined, 0, 0]);
    expect(s[0].end).toBeLessThanOrEqual(s[1].start);
    const jump = scrollStep(s, s[1].start - 1, s[1].start, null);
    expect(jump).toMatchObject({ kind: 'jump', toLine: s[0].start });
  });

  it('a song whose last line ends with (Coro) ends on a reference', () => {
    const chart = `(Coro)
Cantemos juntos hoy

Ultimo verso de la cancion (Coro)`;
    const lines = parseChart(chart).lines;
    expect(lines[lines.length - 1]).toMatchObject({ kind: 'section', text: 'Coro' });
    expect(lines[lines.length - 2].text).toBe('Ultimo verso de la cancion');
    const s = findSections(lines);
    expect(s[1].refTo).toBe(0);
    expect(scrollStep(s, s[1].start - 1, s[1].start, null).kind).toBe('jump');
  });

  it('knows other spellings', () => {
    for (const end of ['(Chorus)', '[Coro]', '  Coro']) {
      const l = parseChart(`Linea de prueba ${end}`.replace('prueba  ', 'prueba ')).lines;
      expect(l[0].text).toBe('Linea de prueba');
      expect(l[1].kind).toBe('section');
    }
    expect(parseChart('Cantar al coro de la iglesia').lines).toHaveLength(1);
  });
});

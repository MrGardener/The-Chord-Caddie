import { describe, expect, it } from 'vitest';
import { parseChord, formatChord, transposeChord, isChord, Chord } from './chord';
import { detectKey, keyName, applyStartChord, romanOf, keyUsesFlats } from './key';
import { arrange } from './arrangement';

const P = (s: string) => parseChord(s)!;
const names = (cs: Chord[], flats = false) => cs.map((c) => formatChord(c, flats));

describe('parseChord', () => {
  it.each([
    ['C', 'maj', 'none', false],
    ['Am', 'min', 'none', false],
    ['G7', 'maj', '7', false],
    ['Cmaj7', 'maj', 'maj7', false],
    ['F#m7', 'min', '7', false],
    ['Bbsus4', 'sus4', 'none', false],
    ['Dsus2', 'sus2', 'none', false],
    ['Cadd9', 'maj', 'none', true],
    ['Em9', 'min', '7', true],
    ['Bdim', 'dim', 'none', false],
    ['Bm7b5', 'dim', 'm7b5', false],
    ['E5', 'power', 'none', false],
    ['A6', 'maj', '6', false],
  ])('%s → %s / %s', (s, triad, seventh, ext) => {
    const c = P(s);
    expect(c.triad).toBe(triad);
    expect(c.seventh).toBe(seventh);
    expect(c.extended).toBe(ext);
  });

  it('reads slash bass', () => {
    expect(P('D/F#').bass).toBe(6);
  });

  it('rejects lyrics', () => {
    for (const w of ['And', 'Hello', 'Chorus', 'x2', 'the', 'Am-', 'Bone']) expect(isChord(w)).toBe(w === 'Am-');
  });
});

describe('transpose', () => {
  it('moves root and bass and keeps the suffix', () => {
    expect(formatChord(transposeChord(P('D/F#'), 2), false)).toBe('E/G#');
    expect(formatChord(transposeChord(P('Am7'), -2), false)).toBe('Gm7');
    expect(formatChord(transposeChord(P('C'), 10), true)).toBe('Bb');
  });
});

describe('detectKey', () => {
  it('finds major and minor keys', () => {
    expect(keyName(detectKey(['C', 'G', 'Am', 'F'].map(P)))).toBe('C');
    expect(keyName(detectKey(['G', 'D', 'Em', 'C'].map(P)))).toBe('G');
    expect(keyName(detectKey(['Am', 'F', 'C', 'G', 'Am'].map(P)))).toBe('Am');
    expect(keyName(detectKey(['Em', 'C', 'D', 'B7', 'Em'].map(P)))).toBe('Em');
  });

  it('spells flat keys with flats', () => {
    expect(keyUsesFlats({ tonic: 10, mode: 'major' })).toBe(true);
    expect(keyUsesFlats({ tonic: 7, mode: 'major' })).toBe(false);
  });

  it('labels roman numerals', () => {
    const k = { tonic: 0, mode: 'major' as const };
    expect(['C', 'G', 'Am', 'F', 'Bb'].map((s) => romanOf(P(s), k))).toEqual(['I', 'V', 'vi', 'IV', 'bVII']);
  });
});

describe('starting chord', () => {
  const song = ['C', 'G', 'Am', 'F'].map(P);
  const key = detectKey(song);

  it('Mode A shifts every chord by the same interval', () => {
    const r = applyStartChord(song, P('D'), key, 'shift');
    expect(names(r.chords)).toEqual(['D', 'A', 'Bm', 'G']);
    expect(r.substitutions).toEqual([]);
  });

  it('Mode A keeps qualities even when the chosen chord differs in quality', () => {
    const r = applyStartChord(song, P('Am'), key, 'shift');
    expect(names(r.chords)).toEqual(['A', 'E', 'F#m', 'D']);
  });

  it('Mode B fits the song into the key of a minor starting chord', () => {
    const r = applyStartChord(song, P('Am'), key, 'fit');
    expect(names(r.chords)).toEqual(['Am', 'E', 'F', 'Dm']);
    expect(keyName(r.key)).toBe('Am');
    expect(r.substitutions.map((s) => formatChord(s.to, false))).toEqual(['F', 'Dm']);
  });

  it('Mode B equals Mode A when the chosen chord already has the same job', () => {
    const a = applyStartChord(song, P('G'), key, 'shift');
    const b = applyStartChord(song, P('G'), key, 'fit');
    expect(names(b.chords)).toEqual(names(a.chords));
  });

  it('Mode B keeps the degree when a song starts on vi', () => {
    const s = ['Am', 'F', 'C', 'G'].map(P);
    const r = applyStartChord(s, P('Em'), { tonic: 0, mode: 'major' }, 'fit');
    expect(names(r.chords)).toEqual(['Em', 'C', 'G', 'D']);
  });

  it('Mode B moves chords outside the key by the key interval', () => {
    const s = ['C', 'Bb', 'F', 'C'].map(P);
    const r = applyStartChord(s, P('G'), { tonic: 0, mode: 'major' }, 'fit');
    expect(names(r.chords)).toEqual(['G', 'F', 'C', 'G']);
  });
});

describe('arrangements', () => {
  const k = { tonic: 7, mode: 'major' as const }; // G
  it('Simple strips to open triads', () => {
    expect(['Cadd9', 'D/F#', 'Em7', 'Dsus4', 'Bm7b5'].map((s) => formatChord(arrange(P(s), 'simple', k), false)))
      .toEqual(['C', 'D', 'Em', 'D', 'Bdim']);
  });
  it('Normal keeps 7ths and sus but drops extensions and slash bass', () => {
    expect(['Cadd9', 'D/F#', 'Em7', 'Dsus4', 'Am9'].map((s) => formatChord(arrange(P(s), 'normal', k), false)))
      .toEqual(['C', 'D', 'Em7', 'Dsus4', 'Am7']);
  });
  it('Most Complete keeps rich chords and adds natural sevenths to plain ones', () => {
    expect(['G', 'C', 'D', 'Em', 'D/F#', 'Cadd9'].map((s) => formatChord(arrange(P(s), 'complete', k), false)))
      .toEqual(['Gmaj7', 'Cmaj7', 'D7', 'Em7', 'D/F#', 'Cadd9']);
  });
});

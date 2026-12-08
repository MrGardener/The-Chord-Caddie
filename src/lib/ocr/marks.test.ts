import { describe, expect, it } from 'vitest';
import { layoutPage, settleChords, type OcrLine, type OcrSymbol, type OcrWord } from './layout';
import { songsFromOcr } from './split';
import { markKind, readMarks } from './marks';

const CAP = 20;
const BASE = 100;

/** Letters of one printed chord, 12 px apart, on one baseline. */
function sym(text: string, x: number, o: { w?: number; top?: number; bottom?: number } = {}): OcrSymbol {
  const bottom = o.bottom ?? BASE;
  const top = o.top ?? (/[A-Z]/.test(text) ? bottom - CAP : bottom - 14);
  return { text, bbox: { x0: x, x1: x + (o.w ?? 11), y0: top, y1: bottom } };
}
const full = { top: BASE - CAP, bottom: BASE, w: 11 }; // a # printed at full height
const raised = { top: BASE - CAP, bottom: BASE - 7, w: 5 }; // a small raised 7

/** "Fa" "m" then one extra mark with its own box. */
function chord(letters: string, mark?: { ch: string; box: { w?: number; top?: number; bottom?: number } }, x = 100): OcrSymbol[] {
  const out = [...letters].map((c, i) => sym(c, x + i * 13));
  if (mark) out.push(sym(mark.ch, x + letters.length * 13 + 2, mark.box));
  return out;
}

describe('markKind', () => {
  it('calls a full-height mark on the baseline a sharp and a small floating one a 7', () => {
    expect(markKind({ x0: 0, x1: 11, y0: BASE - CAP, y1: BASE }, CAP, BASE)).toBe('#');
    expect(markKind({ x0: 0, x1: 5, y0: BASE - CAP, y1: BASE - 7 }, CAP, BASE)).toBe('7');
    expect(markKind({ x0: 0, x1: 5, y0: BASE - 12, y1: BASE - 3 }, CAP, BASE)).toBe('?');
  });
});

describe('readMarks', () => {
  it('reads a full-height mark after the m as a sharp, however the reader spelled it', () => {
    for (const ch of ['!', '?', "'", 't', '\\', '”']) {
      expect(readMarks(chord('Fam', { ch, box: full }))).toMatchObject({ text: 'Fam#', sure: true });
    }
  });

  it('reads a small raised mark as a 7, however the reader spelled it', () => {
    for (const ch of ['?', "'", '!', '”', 'l']) {
      expect(readMarks(chord('Fam', { ch, box: raised }))).toMatchObject({ text: 'Fam7', sure: true });
    }
    expect(readMarks(chord('Re', { ch: '?', box: raised }))).toMatchObject({ text: 'Re7', sure: true });
  });

  it('keeps both a sharp and a seventh when the chord has both', () => {
    const s = [...chord('Fam', { ch: 't', box: full }), sym('?', 160, raised)];
    expect(readMarks(s)?.text).toBe('Fam#7');
  });

  it('turns pieces of a sharp between the root and the m into one sharp', () => {
    const s = [sym('F', 100), sym('a', 113), sym('t', 126, { top: BASE - CAP }), sym('i', 137, { top: BASE - CAP }), sym('m', 150), sym('?', 170, raised)];
    expect(readMarks(s)).toMatchObject({ text: 'Fa#m7', sure: true });
  });

  it('finds a dropped sharp from a letter box that is too wide', () => {
    // "Do#m7" read as "Dom?": the o box swallowed the sharp
    const s = [sym('D', 100), sym('o', 113, { w: 26 }), sym('m', 141, { w: 17 }), sym('?', 160, raised)];
    expect(readMarks(s)).toMatchObject({ text: 'Do#m7', hidden: true });
    // or the m box did
    const t = [sym('F', 100), sym('a', 113, { w: 10 }), sym('m', 125, { w: 31 }), sym('?', 160, raised)];
    expect(readMarks(t)).toMatchObject({ text: 'Fa#m7', hidden: true });
  });

  it('leaves normal letters alone', () => {
    const s = [sym('M', 100), sym('i', 113, { w: 4 }), sym('m', 120, { w: 17 }), sym('?', 140, raised)];
    expect(readMarks(s)).toMatchObject({ text: 'Mim7', hidden: false });
    expect(readMarks(chord('Fam'))).toMatchObject({ text: 'Fam', sure: true, hidden: false });
  });

  it('says it is unsure when a mark is neither clearly raised nor full height', () => {
    const r = readMarks(chord('Fam', { ch: '?', box: { top: BASE - 12, bottom: BASE - 3, w: 5 } }));
    expect(r?.sure).toBe(false);
  });

  it('does not touch a bracket box that runs below the baseline', () => {
    const r = readMarks(chord('Do', { ch: "'", box: { top: BASE - 20, bottom: BASE + 4, w: 11 } }));
    expect(r?.text).not.toContain('#');
  });
});

/** A chord row whose words carry character boxes. */
function chordRow(y: number, words: { text: string; syms?: OcrSymbol[]; x: number }[]): OcrLine {
  const out: OcrWord[] = words.map((w) => {
    const syms = w.syms ?? chord(w.text, undefined, w.x);
    const shifted = syms.map((s) => ({ ...s, bbox: { ...s.bbox, y0: s.bbox.y0 + y - BASE, y1: s.bbox.y1 + y - BASE } }));
    return {
      text: shifted.map((s) => s.text).join(''),
      confidence: 90,
      bbox: { x0: shifted[0].bbox.x0, x1: shifted[shifted.length - 1].bbox.x1, y0: Math.min(...shifted.map((s) => s.bbox.y0)), y1: y },
      symbols: shifted,
    };
  });
  return { words: out };
}
const lyricRow = (y: number, text: string, x = 100): OcrLine => ({
  words: [...text.matchAll(/\S+/g)].map((m) => ({
    text: m[0], confidence: 95,
    bbox: { x0: x + m.index! * 10, x1: x + (m.index! + m[0].length) * 10, y0: y, y1: y + 20 },
  })),
});

describe('layoutPage with character boxes', () => {
  it('keeps Fam# as F#m and a raised mark as a 7 on the same line', () => {
    const [l] = layoutPage([
      chordRow(100, [
        { text: 'Fam', syms: chord('Fam', { ch: '?', box: full }, 100), x: 100 },
        { text: 'Re', syms: chord('Re', { ch: '?', box: raised }, 300), x: 300 },
        { text: 'Mim', syms: chord('Mim', { ch: '?', box: raised }, 500), x: 500 },
      ]),
      lyricRow(130, 'Cuando veo tu gracia y amor siempre'),
    ]);
    expect(l.text.split('\n')[0].trim().split(/\s+/)).toEqual(['Fam#', 'Re7', 'Mim7']);
    // a chord seen clearly is not something to double-check
    expect((l.slots ?? []).filter((s) => s.flag)).toEqual([]);
  });
});

/** Chord rows over lyrics, without character boxes (the older shape of the reader's output). */
const plain = (chords: string[]): OcrLine[] =>
  chords.flatMap((c, i) => [
    { words: [...c.matchAll(/\S+/g)].map((m) => ({ text: m[0], confidence: 92, bbox: { x0: 100 + m.index! * 10, x1: 100 + (m.index! + m[0].length) * 10, y0: 100 + i * 60, y1: 120 + i * 60 } })) },
    lyricRow(130 + i * 60, 'Cuando veo tu gracia y amor'),
  ]);

describe('settling sharp minors from the key', () => {
  it('prefers F#m7 for "Fam?" in a song in A, and says it was a guess', () => {
    const [song] = songsFromOcr([plain(['La     Mi     Re', 'La     Fam?   Mi', 'Re     La     Mi'])]);
    expect(song.text).toContain('Fam#');
    expect(song.checks).toEqual([{ chord: 'Fam#', read: 'Fam?' }]);
  });

  it('keeps Fam7 when F minor belongs to the key', () => {
    const [song] = songsFromOcr([plain(['Dom    Sol    Dom', 'Dom    Fam?   Sol', 'Sol    Dom    Dom'])]);
    expect(song.text).toContain('Fam7');
    expect(song.text).not.toContain('Fam#');
    expect(song.checks).toBeUndefined();
  });

  it('suggests the sharp for a plain "Fam" that only fits as F#m, flagged', () => {
    const [song] = songsFromOcr([plain(['La     Mi     Re', 'La     Fam    Mi', 'Re     La     Mi'])]);
    expect(song.text).toContain('Fa#m');
    expect(song.checks).toEqual([{ chord: 'Fa#m', read: 'Fam' }]);
  });

  it('leaves a plain "Fam" alone when it fits the key', () => {
    const [song] = songsFromOcr([plain(['Dom    Sol    Dom', 'Dom    Fam    Sol', 'Sol    Dom    Dom'])]);
    expect(song.text).toContain('Fam');
    expect(song.text).not.toContain('#');
    expect(song.checks).toBeUndefined();
  });

  it('never changes real sevenths', () => {
    const [song] = songsFromOcr([plain(['Sol    Re7    Sol', 'Do     La7    Re7', 'Mim7   Do7    Sol'])]);
    expect(song.text.split('\n')[0]).toBe('Sol    Re7    Sol');
    expect(song.text).toContain('Mim7');
    expect(song.text).toContain('La7');
    expect(song.text).toContain('Do7');
    expect(song.checks).toBeUndefined();
  });

  it('keeps a sharp seen in the picture, and drops the warning once the key agrees', () => {
    const lines = layoutPage([
      chordRow(100, [
        { text: 'La', x: 100 },
        { text: 'Dom', syms: [sym('D', 200), sym('o', 213, { w: 26 }), sym('m', 241, { w: 17 })], x: 200 },
        { text: 'Mi', x: 400 },
      ]),
      lyricRow(130, 'Cuando veo tu gracia y amor siempre'),
      chordRow(170, [{ text: 'La', x: 100 }, { text: 'Re', x: 200 }, { text: 'Mi', x: 400 }]),
      lyricRow(200, 'Cuando veo tu gracia y amor siempre'),
    ]);
    expect(lines[0].text.split('\n')[0]).toContain('Do#m');
    expect(lines[0].slots?.[0]).toMatchObject({ flag: true, locked: true });
    expect(settleChords(lines)).toEqual([]);
  });
});

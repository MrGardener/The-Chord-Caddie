import { describe, expect, it } from 'vitest';
import { layoutPage, type OcrLine } from './layout';
import { gapMessage, numberGaps, splitBook } from './split';

/** A printed row: words sit at their column in `text` (10 px per character). */
function row(y: number, text: string, opts: { cw?: number; h?: number } = {}): OcrLine {
  const cw = opts.cw ?? 10, h = opts.h ?? 20;
  const words = [...text.matchAll(/\S+/g)].map((m) => ({
    text: m[0],
    confidence: 92,
    bbox: { x0: 100 + m.index! * cw, x1: 100 + (m.index! + m[0].length) * cw, y0: y, y1: y + h },
  }));
  return { words };
}

/** A made-up numbered song of two lyric lines starting at height y. */
const song = (n: number, name: string, y: number): OcrLine[] => [
  row(y, `${n}. ${name}`, { h: 30, cw: 14 }),
  row(y + 50, 'Sol      Do'),
  row(y + 80, `Primera linea de ${name}`),
  row(y + 110, 'Re7       Sol'),
  row(y + 140, `Segunda linea de ${name}`),
];
const page = (...songs: OcrLine[][]) => layoutPage(songs.flat());
const tail = (y: number, word: string): OcrLine[] => [row(y, 'Do    Sol'), row(y + 30, `Sigue ${word} hasta el final`)];

describe('splitBook', () => {
  it('numbers the pages songs start and end on', () => {
    const out = splitBook([
      page(song(1, 'Alba', 100), song(2, 'Rio', 400)),
      page(song(3, 'Mar', 100)),
    ]);
    expect(out.map((s) => [s.number, s.page, s.lastPage])).toEqual([[1, 1, 1], [2, 1, 1], [3, 2, 2]]);
  });

  it('joins a song across pages when the next page starts without a title', () => {
    const out = splitBook([
      page(song(1, 'Alba', 100), song(2, 'Rio', 400)),
      layoutPage(tail(100, 'rio')),
      page(song(3, 'Mar', 100)),
    ]);
    expect(out.map((s) => [s.number, s.page, s.lastPage])).toEqual([[1, 1, 1], [2, 1, 2], [3, 3, 3]]);
    expect(out[1].text).toContain('Segunda linea de Rio');
    expect(out[1].text).toContain('Sigue rio hasta el final');
  });

  it('keeps a page that was not read from breaking the page numbers', () => {
    const out = splitBook([page(song(1, 'Alba', 100)), [], page(song(3, 'Mar', 100))]);
    expect(out.map((s) => s.page)).toEqual([1, 3]);
  });

  it('starts an untitled song when the book begins mid-song', () => {
    const out = splitBook([layoutPage(tail(100, 'antes')), page(song(5, 'Luz', 100))]);
    expect(out.map((s) => [s.title, s.page])).toEqual([['Untitled song', 1], ['Luz', 2]]);
  });
});

describe('numberGaps', () => {
  const songs = (nums: (number | undefined)[]) =>
    nums.map((number, i) => ({ title: `S${i}`, text: 'x', number, page: i + 1, lastPage: i + 1 }));

  it('finds a single missing song', () => {
    const [g] = numberGaps(songs([11, 12, 14]));
    expect(g).toMatchObject({ from: 12, to: 14, missing: [13], afterPage: 2, beforePage: 3 });
  });

  it('finds a run of missing songs', () => {
    const [g] = numberGaps(songs([8, 13]));
    expect(g.missing).toEqual([9, 10, 11, 12]);
  });

  it('ignores songs in order, repeated or going backwards, and huge jumps', () => {
    expect(numberGaps(songs([1, 2, 3]))).toEqual([]);
    expect(numberGaps(songs([4, 4, 2]))).toEqual([]);
    expect(numberGaps(songs([2, 700]))).toEqual([]);
  });

  it('skips songs without a number when looking for holes', () => {
    expect(numberGaps(songs([3, undefined, 4]))).toEqual([]);
    expect(numberGaps(songs([3, undefined, 6]))[0].missing).toEqual([4, 5]);
  });

  it('works from real page layouts', () => {
    const out = splitBook([page(song(7, 'Alba', 100), song(8, 'Rio', 400)), page(song(11, 'Mar', 100))]);
    const [g] = numberGaps(out);
    expect(gapMessage(g)).toBe('Songs 9 and 10 seem to be missing — check pages 1 and 2');
  });
});

describe('gapMessage', () => {
  const g = (missing: number[], afterPage: number, beforePage: number) => ({ from: missing[0] - 1, to: missing[missing.length - 1] + 1, missing, afterPage, beforePage });
  it('names one song and the page', () => {
    expect(gapMessage(g([13], 5, 5))).toBe('Song 13 seems to be missing — check page 5');
  });
  it('names a run and the pages between', () => {
    expect(gapMessage(g([9, 10, 11, 12], 2, 3))).toBe('Songs 9 to 12 seem to be missing — check pages 2 and 3');
    expect(gapMessage(g([9, 10, 11], 2, 5))).toBe('Songs 9 to 11 seem to be missing — check pages 2 to 5');
  });
});

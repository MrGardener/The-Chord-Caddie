import { describe, expect, it } from 'vitest';
import { layoutPage, type OcrLine } from './layout';
import { splitPages, songsFromOcr } from './split';
import { importText } from '../parse/importer';

/** A printed row: words sit at their column in `text` (10 px per character). */
function row(y: number, text: string, opts: { cw?: number; h?: number; conf?: number; x?: number } = {}): OcrLine {
  const cw = opts.cw ?? 10, h = opts.h ?? 20, conf = opts.conf ?? 92, x = opts.x ?? 100;
  const words = [...text.matchAll(/\S+/g)].map((m) => ({
    text: m[0],
    confidence: conf,
    bbox: { x0: x + m.index! * cw, x1: x + (m.index! + m[0].length) * cw, y0: y, y1: y + h },
  }));
  return { words };
}

describe('layoutPage', () => {
  it('puts each chord over the word it was printed above', () => {
    const [l] = layoutPage([
      row(100, 'Sol      Do       Sol'),
      row(130, 'Cuando veo tu gracia y amor'),
    ]);
    const [chords, lyric] = l.text.split('\n');
    expect(lyric).toBe('Cuando veo tu gracia y amor');
    expect(chords.indexOf('Sol')).toBe(0);
    expect(chords).toBe('Sol      Do       Sol');
  });

  it('follows proportional text: character width differs per word', () => {
    const lyric: OcrLine = { words: [
      { text: 'iiii', confidence: 95, bbox: { x0: 100, x1: 120, y0: 130, y1: 150 } },
      { text: 'MMMM', confidence: 95, bbox: { x0: 130, x1: 250, y0: 130, y1: 150 } },
    ] };
    const chords: OcrLine = { words: [
      { text: 'Re', confidence: 95, bbox: { x0: 190, x1: 210, y0: 100, y1: 120 } },
    ] };
    const [l] = layoutPage([chords, lyric]);
    // x=190 is two characters into the wide word: "iiii " is 5 columns
    expect(l.text.split('\n')[0]).toBe('       Re');
  });

  it('keeps chords in order with a space between, and extends past the line end', () => {
    const [l] = layoutPage([
      row(100, 'Sol Do Re       Sol-Do-Sol'),
      row(130, 'Hay paz'),
    ]);
    const [chords] = l.text.split('\n');
    expect(chords.startsWith('Sol Do')).toBe(true);
    expect(chords.split(/\s+/)).toEqual(['Sol', 'Do', 'Re', 'Sol-Do-Sol']);
    expect(chords.indexOf('Sol-Do-Sol')).toBeGreaterThan('Hay paz'.length);
  });

  it('repairs chord reading mistakes on chord lines only', () => {
    const out = layoutPage([
      row(100, 'Re?    Rel    La”    Fam    Famtt   Sim4t   So|   D0'),
      row(130, 'Un canto nuevo al Señor cantad a Dios todos'),
      row(170, 'Sol    Re!   Sol-Do-So|'),
      row(200, 'Mi canto sube hasta el cielo'),
    ]);
    const first = out[0].text.split('\n')[0].split(/\s+/);
    expect(first).toEqual(['Re7', 'Re7', 'La7', 'Fam', 'Fam#', 'Sim#', 'Sol', 'Do']);
    expect(out[1].text.split('\n')[0].split(/\s+/)).toEqual(['Sol', 'Re7', 'Sol-Do-Sol']);
  });

  it('never rewrites lyric lines', () => {
    const out = layoutPage([row(100, 'Fatal Rel So| Sit tu amor'), row(130, 'La luz del Re nos guía')]);
    expect(out.map((l) => l.text)).toEqual(['Fatal Rel So| Sit tu amor', 'La luz del Re nos guía']);
    expect(out.every((l) => !l.hasChords)).toBe(true);
  });

  it('does not take a lyric line with a few note names for a chord line', () => {
    const out = layoutPage([row(100, 'La Sol ven a mi lado')]);
    expect(out[0].hasChords).toBe(false);
  });

  it('joins a raised 7 that was read as its own word', () => {
    const chords: OcrLine = { words: [
      { text: 'Re', confidence: 90, bbox: { x0: 100, x1: 120, y0: 100, y1: 120 } },
      { text: '7', confidence: 90, bbox: { x0: 122, x1: 128, y0: 96, y1: 108 } },
      { text: 'Sol', confidence: 90, bbox: { x0: 200, x1: 230, y0: 100, y1: 120 } },
    ] };
    const [l] = layoutPage([chords, row(130, 'Alabad al Rey de reyes')]);
    expect(l.text.split('\n')[0].split(/\s+/)).toEqual(['Re7', 'Sol']);
  });

  it('drops faint noise without chords but keeps unsure chord lines', () => {
    const out = layoutPage([
      row(60, 'xk l mmm', { conf: 30 }),
      row(100, 'Sol    Do', { conf: 40 }),
      row(130, 'Santo santo santo'),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].hasChords).toBe(true);
  });

  it('orders lines top to bottom across separate blocks and joins split rows', () => {
    const second = row(130, 'Dios es fiel');
    const first = row(100, 'Sol      Do');
    const rightHalf = row(130, 'siempre', { x: 600 });
    const out = layoutPage([second, rightHalf, first]);
    expect(out).toHaveLength(1);
    expect(out[0].lyric).toBe('Dios es fiel siempre');
  });

  it('lays out a chord line with no lyric using the average character width', () => {
    const [l] = layoutPage([row(100, 'Sol    Do    Sol')]);
    expect(l.chordsOnly).toBe(true);
    expect(l.text).toBe('Sol    Do    Sol');
  });

  it('keeps "(Coro)" and repeat marks as read', () => {
    const out = layoutPage([row(100, '(Coro)'), row(130, 'Sol      Do'), row(160, '// Gloria a Dios // en lo alto')]);
    expect(out.map((l) => l.text.split('\n').pop())).toEqual(['(Coro)', '// Gloria a Dios // en lo alto']);
  });
});

const song1 = (y: number): OcrLine[] => [
  row(y, '1. Luz Del Alba', { h: 30, cw: 14 }),
  row(y + 50, 'Sol      Do       Sol'),
  row(y + 80, 'Despierta mi alma al cantar'),
  row(y + 110, 'Re7        Sol'),
  row(y + 140, 'Tu gracia me guarda hoy'),
];
const song2 = (y: number): OcrLine[] => [
  row(y, '2) Rio De Paz', { h: 30, cw: 14 }),
  row(y + 50, 'Lam    Mi7    Lam'),
  row(y + 80, 'Corre el rio hacia el mar'),
];

describe('splitPages', () => {
  it('finds two songs on one page and strips the numbers', () => {
    const songs = songsFromOcr([[...song1(100), ...song2(400)]]);
    expect(songs.map((s) => s.title)).toEqual(['Luz Del Alba', 'Rio De Paz']);
    expect(songs[0].text.split('\n')).toHaveLength(4);
    expect(songs[1].text).toContain('Corre el rio hacia el mar');
  });

  it('keeps the songbook number of each numbered title', () => {
    const songs = songsFromOcr([[...song1(100), ...song2(400)]]);
    expect(songs.map((s) => s.number)).toEqual([1, 2]);
  });

  it('finds a title by its taller text when it has no number', () => {
    const songs = songsFromOcr([[
      row(100, 'Cantad Al Señor', { h: 34, cw: 16 }),
      row(150, 'Sol      Do'),
      row(180, 'Cantad al Señor un canto nuevo'),
      row(210, 'Re    Sol'),
      row(240, 'Todos los pueblos le alaben'),
    ]]);
    expect(songs).toHaveLength(1);
    expect(songs[0].title).toBe('Cantad Al Señor');
  });

  it('does not take a numbered verse that has chords above it for a title', () => {
    const songs = songsFromOcr([[
      ...song1(100),
      row(300, 'Sol     Do'),
      row(330, '2. Segunda estrofa del canto'),
    ]]);
    expect(songs).toHaveLength(1);
  });

  it('continues the last song on a page with no title', () => {
    const songs = songsFromOcr([song1(100), [row(100, 'Do    Sol'), row(130, 'Sigue el canto sin fin')]]);
    expect(songs).toHaveLength(1);
    expect(songs[0].text).toContain('Sigue el canto sin fin');
  });

  it('starts an untitled song when the first photo has no title', () => {
    const songs = songsFromOcr([[row(100, 'Do    Sol'), row(130, 'Sigue el canto sin fin')]]);
    expect(songs).toEqual([{ title: 'Untitled song', text: 'Do    Sol\nSigue el canto sin fin' }]);
  });

  it('gives text the existing importer reads', () => {
    const [s] = songsFromOcr([song1(100)]);
    const r = importText(s.text);
    expect(r.lines.filter((l) => l.kind === 'lyric')).toHaveLength(2);
    expect(r.lines[0].chords.map((c) => c.chord)).toHaveLength(3);
  });

  it('is empty for empty input', () => {
    expect(splitPages([[]])).toEqual([]);
  });
});

describe('page edge marks', () => {
  it('drops a lone mark far to the left and keeps a first chord that stands apart', () => {
    const out = layoutPage([
      row(100, 'Do          Sol      Re', { x: 300 }),
      row(130, 'Alabad al Señor siempre', { x: 300 }),
      { words: [{ text: 'D', confidence: 80, bbox: { x0: 0, x1: 18, y0: 160, y1: 190 } }, ...row(160, '16. Por Eso Gracias', { x: 300 }).words] },
    ]);
    expect(out[0].text.split('\n')[0].trim().split(/\s+/)).toEqual(['Do', 'Sol', 'Re']);
    expect(out[1].lyric).toBe('16. Por Eso Gracias');
  });

  it('treats a lone English letter among solfège chords as a speck', () => {
    const [l] = layoutPage([row(100, 'D        Re    Sol     La'), row(130, 'Dios es bueno con nosotros')]);
    expect(l.text.split('\n')[0].trim().split(/\s+/)).toEqual(['Re', 'Sol', 'La']);
  });

  it('repairs a sharp minor seventh read as "Solitm?"', () => {
    const [l] = layoutPage([row(100, 'La   Si   Solitm?  Fattm?  Sisuss'), row(130, 'Espera por la mañana antes del sol')]);
    expect(l.text.split('\n')[0].trim().split(/\s+/)).toEqual(['La', 'Si', 'Sol#m7', 'Fa#m7', 'Sisus4']);
  });
});

describe('title cleanup', () => {
  it('drops specks the reader picked up after a title', () => {
    const songs = songsFromOcr([[
      { words: [...row(100, '1. Luz Del Alba', { h: 30, cw: 14 }).words, { text: 'LOA', confidence: 60, bbox: { x0: 1200, x1: 1250, y0: 100, y1: 130 } }] },
      row(150, 'Sol      Do'),
      row(180, 'Despierta mi alma al cantar'),
    ]]);
    expect(songs[0].title).toBe('Luz Del Alba');
  });
});

// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { parseChart, chordTokens } from './chart';
import { importText, fetchPage, pickBaseline, htmlTitle } from './importer';

const OVER = `[Verse 1]
G        D
Hello my friend
Em          C
How have you been

[Chorus]
C    G
La la la
`;

describe('parseChart', () => {
  it('pairs chord lines with the lyric line below, keeping columns', () => {
    const { lines } = parseChart(OVER);
    expect(lines.map((l) => l.kind)).toEqual(['section', 'lyric', 'lyric', 'blank', 'section', 'lyric']);
    expect(lines[1].text).toBe('Hello my friend');
    expect(lines[1].chords.map((c) => [c.chord, c.col])).toEqual([['G', 0], ['D', 9]]);
    expect(lines[0].text).toBe('Verse 1');
  });

  it('reads inline [C]hordPro and directives', () => {
    const { lines, title, artist } = parseChart('{title: Song}\n{artist: Band}\n{soc}\n[G]Hello [D]there\n{eoc}');
    expect([title, artist]).toEqual(['Song', 'Band']);
    expect(lines[0]).toMatchObject({ kind: 'section', text: 'Chorus' });
    expect(lines[1].text).toBe('Hello there');
    expect(lines[1].chords.map((c) => [c.chord, c.col])).toEqual([['G', 0], ['D', 6]]);
  });

  it('keeps chord-only lines and intro chords next to a header', () => {
    const { lines } = parseChart('[Intro] G D | Em C\n\nG   D\n\nChorus:\nRepeat Chorus');
    expect(lines[0]).toMatchObject({ kind: 'section', text: 'Intro' });
    expect(lines[1].chords.map((c) => c.chord)).toEqual(['G', 'D', 'Em', 'C']);
    expect(lines[3]).toMatchObject({ kind: 'lyric', text: '' });
    expect(lines.filter((l) => l.kind === 'section').map((l) => l.text)).toEqual(['Intro', 'Chorus', 'Repeat Chorus']);
  });

  it('does not mistake lyrics for chords', () => {
    expect(chordTokens('A day in the life')).toBeNull();
    expect(chordTokens('Am  (x2)')).toEqual([{ chord: 'Am', col: 0 }]);
  });
});

describe('importer', () => {
  it('picks the simplest version from a page with several', () => {
    const html = `<html><head><title>Hello Chords by The Band</title></head><body>
      <pre>[Verse]\nGmaj7   Dsus4/F#  Em9\nHello my friend</pre>
      <pre>[Verse]\nG       D        Em\nHello my friend</pre>
    </body></html>`;
    const r = importText(html, 'https://example.com/x');
    expect(r.versionsFound).toBe(2);
    expect(r.lines[1].chords.map((c) => c.chord)).toEqual(['G', 'D', 'Em']);
    expect([r.title, r.artist]).toEqual(['Hello', 'The Band']);
  });

  it('reads [ch] markup embedded in page data', () => {
    const data = JSON.stringify({ store: { page: { content: '[Chorus]\r\n[tab][ch]C[/ch]   [ch]G[/ch]\r\nLa la la[/tab]' } } });
    const html = `<html><body><div class="js-store" data-content='${data.replace(/'/g, '&#39;')}'></div></body></html>`;
    const r = importText(html);
    expect(r.lines[1]).toMatchObject({ text: 'La la la' });
    expect(r.lines[1].chords.map((c) => c.chord)).toEqual(['C', 'G']);
  });

  it('accepts pasted plain text', () => {
    expect(importText(OVER).lines.length).toBe(6);
  });

  it('explains when nothing usable was found', () => {
    expect(() => importText('just some words')).toThrow(/No chords found/);
    expect(pickBaseline(['nothing here'])).toBeNull();
  });

  it('splits "Artist - Title" page titles', () => {
    expect(htmlTitle('<title>Oasis - Wonderwall Chords | Site</title>')).toEqual({ artist: 'Oasis', title: 'Wonderwall' });
  });

  it('falls back to the proxy, then to a paste message', async () => {
    const calls: string[] = [];
    const ok = vi.fn(async (u: string) => {
      calls.push(u);
      if (!u.startsWith('https://proxy')) throw new TypeError('Failed to fetch');
      return new Response('<pre>G D</pre>');
    }) as unknown as typeof fetch;
    await expect(fetchPage('https://a.b/c', 'https://proxy/?u={url}', ok)).resolves.toContain('G D');
    expect(calls[1]).toBe('https://proxy/?u=https%3A%2F%2Fa.b%2Fc');

    const bad = (async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    await expect(fetchPage('https://a.b/c', undefined, bad)).rejects.toThrow(/paste/);
  });
});

describe('real-world chart lines', () => {
  // From a Spanish chart: dashed chords, a note after the chords, and a Spanish heading.
  const CHART = [
    '      C          G              D--D  segunda vuelta solo un D',
    'Mi ternura y mi amor por vez primera.',
    'ESTROFA II',
    'G       D',
    'Otra linea',
  ].join('\n');

  it('reads the chords, keeps the note separately and pairs the lyric', () => {
    const { lines } = parseChart(CHART);
    expect(lines[0]).toMatchObject({ kind: 'text', text: 'segunda vuelta solo un D' });
    expect(lines[1].text).toBe('Mi ternura y mi amor por vez primera.');
    expect(lines[1].chords.map((c) => [c.chord, c.col])).toEqual([['C', 6], ['G', 17], ['D', 32], ['D', 35]]);
  });

  it('knows Spanish section names with Roman numerals', () => {
    const { lines } = parseChart(CHART);
    expect(lines[2]).toMatchObject({ kind: 'section', text: 'ESTROFA II' });
    expect(['Coro', 'CORO:', '[Puente]', 'Estribillo x2', 'Introducción', 'Precoro'].map((h) => parseChart(h).lines[0].kind))
      .toEqual(['section', 'section', 'section', 'section', 'section', 'section']);
  });

  it('still treats normal lyrics as lyrics', () => {
    for (const l of ['A day in the life', 'Dame tu amor', 'Am I wrong', 'C G hello world', 'La la la'])
      expect(parseChart(l).lines[0].chords, l).toEqual([]);
  });
});

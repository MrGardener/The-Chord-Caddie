import { describe, expect, it } from 'vitest';
import { nudge, layoutRow, SLOTS, displayCol } from './nudge';
import { findSections, scrollStep } from './sections';
import { parseChart } from './parse/chart';

describe('nudge', () => {
  const line = { text: 'Hello my friend, how are you', chords: [{ col: 0, beat: 0 }, { col: 9, beat: 5 }, { col: 20, beat: 11 }] };

  it('character snap moves one column and keeps beat in step', () => {
    const r = nudge(line, 1, 1, 'char');
    expect(r.chords[1].col).toBe(10);
    expect(r.chords[1].beat).toBe(Math.round((10 / 28) * SLOTS));
    expect(line.chords[1].col).toBe(9); // immutable
  });

  it('beat grid moves one slot and recomputes the column', () => {
    const r = nudge(line, 1, -1, 'beat');
    expect(r.chords[1].beat).toBe(4);
    expect(r.chords[1].col).toBe(Math.round((4 * 28) / SLOTS));
  });

  it('never passes a neighbour or leaves the line', () => {
    expect(nudge(line, 0, -1, 'char').chords[0].col).toBe(0);
    let l = line;
    for (let i = 0; i < 20; i++) l = nudge(l, 1, 1, 'char');
    expect(l.chords[1].col).toBe(19);
    let b = line;
    for (let i = 0; i < 20; i++) b = nudge(b, 2, 1, 'beat');
    expect(b.chords[2].beat).toBe(SLOTS - 1);
  });

  it('displays by the active mode', () => {
    expect(displayCol({ col: 3, beat: 8 }, { text: 'x'.repeat(32) }, 'char')).toBe(3);
    expect(displayCol({ col: 3, beat: 8 }, { text: 'x'.repeat(32) }, 'beat')).toBe(16);
  });

  it('lays out a chord row without overlaps', () => {
    expect(layoutRow([{ name: 'Cmaj7', col: 0 }, { name: 'G', col: 2 }, { name: 'Am', col: 10 }])).toEqual([0, 6, 10]);
  });
});

const REFERENCED = `[Verse 1]
G  D
one
[Chorus]
C  G
la la
[Verse 2]
G  D
two
[Chorus]

[Outro]
G
end`;

const WRITTEN_OUT = `[Chorus]
C  G
la la
[Verse]
G
one
[Chorus]
C  G
la la`;

describe('smart chorus', () => {
  it('links a bare [Chorus] back to the written-out one', () => {
    const s = findSections(parseChart(REFERENCED).lines);
    expect(s.map((x) => [x.name, x.hasBody, x.refTo])).toEqual([
      ['Verse 1', true, undefined],
      ['Chorus', true, undefined],
      ['Verse 2', true, undefined],
      ['Chorus', false, 1],
      ['Outro', true, undefined],
    ]);
  });

  it('jumps up at the reference and returns after the chorus', () => {
    const s = findSections(parseChart(REFERENCED).lines);
    const ref = s[3];
    const jump = scrollStep(s, ref.start - 1, ref.start, null);
    expect(jump).toMatchObject({ kind: 'jump', toLine: s[1].start });
    if (jump.kind !== 'jump') throw new Error();
    expect(scrollStep(s, s[1].start, s[1].start + 1, jump.jump)).toMatchObject({ kind: 'none' });
    expect(scrollStep(s, s[1].end - 1, s[1].end, jump.jump)).toEqual({ kind: 'return', toLine: ref.end, jump: null });
  });

  it('catches a reference skipped over in one frame', () => {
    const s = findSections(parseChart(REFERENCED).lines);
    expect(scrollStep(s, s[3].start - 2, s[3].start + 1, null).kind).toBe('jump');
  });

  it('scrolls straight down when every chorus is written out', () => {
    const lines = parseChart(WRITTEN_OUT).lines;
    const s = findSections(lines);
    expect(s.every((x) => x.refTo === undefined)).toBe(true);
    for (let i = 1; i < lines.length; i++) expect(scrollStep(s, i - 1, i, null).kind).toBe('none');
  });
});

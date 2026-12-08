import { describe, expect, it } from 'vitest';
import { renameChord, deleteChord, addChord, songToText } from './edit';
import { parseChart } from './parse/chart';

const CHART = `[Verse]
G        D
Hello my friend
Em
How are you

[Chorus]
C   G   Am   F`;

const lines = () => parseChart(CHART).lines;

describe('editing chords', () => {
  it('renames and deletes one chord', () => {
    const l = lines()[1];
    expect(renameChord(l, 1, 'D7').chords.map((c) => c.chord)).toEqual(['G', 'D7']);
    expect(deleteChord(l, 0).chords.map((c) => c.chord)).toEqual(['D']);
  });

  it('adds a missing chord in position order', () => {
    const l = addChord(lines()[2], 8, 'C'); // "How are you" had only Em
    expect(l.chords.map((c) => [c.chord, c.col])).toEqual([['Em', 0], ['C', 8]]);
    expect(l.chords[1].beat).toBeGreaterThan(l.chords[0].beat);
  });

  it('replaces a chord tapped at the same spot', () => {
    expect(addChord(lines()[1], 9, 'Bm').chords.map((c) => c.chord)).toEqual(['G', 'Bm']);
  });

  it('adds chords to a line that had none', () => {
    const plain = parseChart('just words here').lines[0];
    expect(addChord(plain, 5, 'A').chords).toEqual([{ chord: 'A', col: 5, beat: 5 }]);
  });
});

describe('edit as text', () => {
  it('round-trips a song through text', () => {
    const text = songToText(lines());
    expect(text).toBe(CHART);
    expect(parseChart(text).lines).toEqual(lines());
  });

  it('keeps nudged positions and pushes apart overlapping chords', () => {
    const l = { ...lines()[1], chords: [{ chord: 'Gmaj7', col: 0, beat: 0 }, { chord: 'D', col: 3, beat: 3 }] };
    expect(songToText([l]).split('\n')[0]).toBe('Gmaj7 D');
  });

  it('fixing an unknown chord in the text makes the whole line detected', () => {
    const broken = parseChart('G   Dxx\nHello').lines; // one bad token: read as lyrics
    expect(broken[0].chords).toEqual([]);
    const fixed = parseChart(songToText(broken).replace('Dxx', 'D')).lines;
    expect(fixed[0].chords.map((c) => c.chord)).toEqual(['G', 'D']);
    expect(fixed[0].text).toBe('Hello');
  });
});

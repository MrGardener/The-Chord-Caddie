import { describe, expect, it } from 'vitest';
import { ukulele, charango } from './others';
import { chordTones } from './search';
import { parseChord, SHARP_NAMES } from '../lib/theory/chord';

const shape = (i: { voicing: (n: string) => { frets: (number | null)[] } | null }, n: string) => i.voicing(n)?.frets.join('');

describe('ukulele shapes', () => {
  it('matches the well-known beginner shapes', () => {
    expect(['C', 'G', 'Am', 'F', 'D', 'A7', 'C7', 'A'].map((c) => shape(ukulele, c)))
      .toEqual(['0003', '0232', '2000', '2010', '2220', '0100', '0001', '2100']);
  });
});

describe('charango shapes (G C E A E)', () => {
  it('matches the well-known beginner shapes', () => {
    expect(['C', 'G', 'Am', 'F', 'D'].map((c) => shape(charango, c)))
      .toEqual(['00030', '02323', '20000', '20101', '22202']);
  });

  it('is drawn as five pairs', () => {
    expect(charango.doubled).toBe(true);
    expect(charango.stringNames).toHaveLength(5);
  });
});

describe('every common chord is playable', () => {
  const tuningOf = { ukulele: [67, 60, 64, 69], charango: [67, 72, 64, 69, 76] };
  for (const [name, inst] of [['ukulele', ukulele], ['charango', charango]] as const) {
    it(name, () => {
      for (const root of SHARP_NAMES)
        for (const q of ['', 'm', '7', 'm7', 'maj7', 'sus4', 'sus2', 'dim', '6']) {
          const f = inst.voicing(root + q);
          expect(f, root + q).not.toBeNull();
          // every sounding note belongs to the chord
          const tones = chordTones(parseChord(root + q)!);
          f!.frets.forEach((fr, s) => expect(tones, `${root + q} string ${s}`).toContain((tuningOf[name][s] + fr!) % 12));
          const fretted = f!.frets.filter((x) => x! > 0) as number[];
          if (fretted.length) expect(Math.max(...fretted) - Math.min(...fretted)).toBeLessThanOrEqual(4);
        }
    });
  }
});

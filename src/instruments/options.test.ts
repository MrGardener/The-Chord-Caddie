import { describe, expect, it } from 'vitest';
import { guitar } from './guitar';
import { ukulele, charango } from './others';
import { shapeOptions, oneFingerChords, movedShapes } from './options';
import { describeShape } from './fingers';
import type { Fingering, Instrument } from './types';

const fmt = (f: Fingering) => f.frets.map((x) => (x === null ? 'x' : x)).join(f.frets.some((x) => (x ?? 0) > 9) ? ',' : '');
const way = (inst: Instrument, name: string, kind: string) => {
  const o = shapeOptions(inst, name).find((x) => x.kind === kind);
  return o ? fmt(o.fingering) : null;
};
const titles = (inst: Instrument, name: string) => shapeOptions(inst, name).map((o) => o.title);

describe('other ways to play', () => {
  it('starts with the usual shape', () => {
    for (const inst of [guitar, ukulele, charango]) {
      const [first] = shapeOptions(inst, 'C');
      expect(first.kind).toBe('usual');
      expect(first.fingering).toEqual(inst.voicing('C'));
    }
  });

  it('offers easy guitar versions on the top strings', () => {
    expect(way(guitar, 'C', 'easy')).toBe('xxx010');
    expect(way(guitar, 'G', 'easy')).toBe('xx0003');
    expect(way(guitar, 'F', 'easy')).toBe('xxx211');
    expect(way(guitar, 'Bb', 'easy')).toBe('xxx331');
    expect(way(guitar, 'Am', 'easy')).toBe('xxx210');
  });

  it('keeps every string on ukulele and charango', () => {
    for (const inst of [ukulele, charango]) {
      for (const name of ['C', 'F', 'G', 'D', 'Am', 'Bb']) {
        for (const o of shapeOptions(inst, name)) expect(o.fingering.frets).not.toContain(null);
      }
    }
  });

  it('shows one finger across several strings like a bridge', () => {
    expect(way(guitar, 'Am', 'one-finger')).toBe('xxx555');
    expect(way(ukulele, 'F', 'easy')).toBe('5550');
    expect(way(charango, 'C', 'one-finger')).toBe('00330');
    const steps = describeShape(guitar, shapeOptions(guitar, 'Am').find((o) => o.kind === 'one-finger')!.fingering);
    expect(steps[0]).toBe('Index finger (1): lay it flat across the 5th fret, from the G string to the high E string (a barre)');
  });

  it('moves the G shape up two frets to make A', () => {
    expect(titles(guitar, 'A')).toContain('G shape, 2 frets up');
    const g = movedShapes(guitar, 'A').find((m) => m.from === 'G')!;
    expect(fmt(g.f)).toBe('542225');
    expect(g.f.fingers).toEqual([3, 2, 1, 1, 1, 4]);
    expect(g.f.barre).toBe(2);
    // the same idea on ukulele: G (0232) two frets up
    expect(fmt(movedShapes(ukulele, 'A').find((m) => m.from === 'G')!.f)).toBe('2454');
  });

  it('finds the E shape behind the barre F and moves shapes on charango', () => {
    expect(movedShapes(guitar, 'F').find((m) => m.from === 'E')!.f.frets).toEqual([1, 3, 3, 2, 1, 1]);
    expect(titles(charango, 'D')).toContain('C shape, 2 frets up');
  });

  it('uses four fingers at most in every option', () => {
    for (const inst of [guitar, ukulele, charango]) {
      for (const name of ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'Cm', 'Dm', 'Em', 'Fm', 'Gm', 'Am', 'Bm', 'G7', 'Cmaj7', 'Bb', 'F#m']) {
        for (const o of shapeOptions(inst, name)) {
          const fingers = o.fingering.fingers ?? [];
          expect(Math.max(0, ...fingers.map((x) => x ?? 0))).toBeLessThanOrEqual(4);
        }
      }
    }
  });

  it('lists one-finger chords for each instrument', () => {
    const names = (inst: Instrument) => oneFingerChords(inst).map((c) => c.name);
    expect(names(guitar)).toEqual(expect.arrayContaining(['C', 'G', 'A', 'Em', 'E7', 'G7']));
    expect(names(ukulele)).toEqual(expect.arrayContaining(['C', 'Am', 'A7', 'C7', 'F', 'D']));
    expect(names(charango)).toEqual(expect.arrayContaining(['C', 'Am', 'A7', 'C7']));
    for (const c of oneFingerChords(ukulele)) {
      expect(new Set(c.f.fingers!.filter((x) => x !== null)).size).toBeLessThanOrEqual(1);
    }
  });
});

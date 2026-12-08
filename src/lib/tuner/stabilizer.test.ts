import { describe, expect, it } from 'vitest';
import { PitchTracker, advise } from './stabilizer';
import { midiToFreq } from './pitch';
import { TUNINGS } from './tunings';

const STD = TUNINGS[0].notes;
const A = 1; // A string, MIDI 45

/** Deterministic noise in [-1, 1]. */
function noise(seed = 7) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
}
const freqAt = (string: number, cents: number) => midiToFreq(STD[string] + cents / 100);
const spread = (xs: number[]) => Math.max(...xs) - Math.min(...xs);

describe('pitch tracker', () => {
  it('steadies a noisy note: the needle barely moves', () => {
    const t = new PitchTracker();
    const rnd = noise();
    const raw: number[] = [];
    const shown: number[] = [];
    for (let i = 0; i < 120; i++) {
      const c = -20 + rnd() * 15;
      raw.push(c);
      shown.push(t.update(freqAt(A, c), STD, null)!.cents);
    }
    const settled = shown.slice(40);
    expect(spread(raw)).toBeGreaterThan(25);
    expect(spread(settled)).toBeLessThanOrEqual(10);
    expect(Math.abs(settled.reduce((a, b) => a + b) / settled.length + 20)).toBeLessThan(3);
  });

  it('follows the peg being turned', () => {
    const t = new PitchTracker();
    let r = null;
    for (let i = 0; i <= 90; i++) r = t.update(freqAt(A, -40 + (40 * i) / 90), STD, null); // -40 → 0 over 1.5 s
    for (let i = 0; i < 30; i++) r = t.update(freqAt(A, 0), STD, null);
    expect(Math.abs(r!.cents)).toBeLessThanOrEqual(3);
  });

  it('ignores one-off wild readings such as octave slips', () => {
    const t = new PitchTracker();
    for (let i = 0; i < 30; i++) t.update(freqAt(A, 5), STD, null);
    const r1 = t.update(freqAt(A, 1200 + 5), STD, null); // one frame an octave up
    const r2 = t.update(freqAt(A, 250), STD, A); // one wild frame while locked
    expect(r1).toMatchObject({ string: A, cents: 5 });
    expect(r2).toMatchObject({ string: A, cents: 5 });
  });

  it('switches string only when the new string holds', () => {
    const t = new PitchTracker();
    for (let i = 0; i < 20; i++) t.update(freqAt(A, 0), STD, null);
    for (let i = 0; i < 3; i++) expect(t.update(freqAt(2, 0), STD, null)!.string).toBe(A);
    expect(t.update(freqAt(2, 0), STD, null)!.string).toBe(2);
  });

  it('holds the reading through short gaps, then clears', () => {
    const t = new PitchTracker();
    for (let i = 0; i < 10; i++) t.update(freqAt(A, -10), STD, null);
    for (let i = 0; i < 39; i++) expect(t.update(null, STD, null)).not.toBeNull();
    expect(t.update(null, STD, null)).toBeNull();
  });
});

describe('peg advice', () => {
  it('says which way and how much', () => {
    expect(advise(-45, false)).toEqual({ state: 'low', text: 'Too low: tighten the peg more' });
    expect(advise(-12, false)).toEqual({ state: 'low', text: 'Too low: tighten the peg a little' });
    expect(advise(18, false)).toEqual({ state: 'high', text: 'Too high: loosen the peg a little' });
    expect(advise(3, false).state).toBe('in');
  });

  it('does not flicker at the edge of in tune', () => {
    expect(advise(6, false).state).toBe('high');
    expect(advise(6, true).state).toBe('in');
    expect(advise(8, true).state).toBe('high');
  });
});

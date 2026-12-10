import { describe, expect, it } from 'vitest';
import { detectPitch, midiToFreq, nearestNote, noteParts, pitchClassName } from './pitch';
import { DETECT_RANGE, PIANO_NOTES, TUNINGS } from './tunings';
import { PitchTracker, advisePiano, adviseQuena, isLowPianoKey } from './stabilizer';

const SR = 44100;
const N = 8192;

/** Sum of partials; `amps[k]` is the loudness of partial k+1. `b` is piano inharmonicity. */
function tone(f0: number, amps: number[], b = 0): Float32Array {
  const buf = new Float32Array(N);
  amps.forEach((a, k) => {
    const n = k + 1;
    const f = n * f0 * Math.sqrt(1 + b * n * n);
    if (f > SR / 2.2) return;
    for (let i = 0; i < N; i++) buf[i] += a * Math.sin((2 * Math.PI * f * i) / SR);
  });
  return buf;
}
const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

describe('detectPitch across a wide range', () => {
  const pure = [0.4];
  it.each([55, 110, 880, 1760])('pure tone at %i Hz within 3 cents', (f) => {
    const got = detectPitch(tone(f, pure), SR, 27, 4300)!;
    expect(got).not.toBeNull();
    expect(Math.abs(cents(got, f))).toBeLessThan(3);
  });
  it.each([55, 110, 880, 1760])('tone with harmonics at %i Hz within 5 cents', (f) => {
    const got = detectPitch(tone(f, [0.3, 0.25, 0.15, 0.1]), SR, 27, 4300)!;
    expect(Math.abs(cents(got, f))).toBeLessThan(5);
  });
  it('very low piano bass (A1, 55 Hz) with a weak fundamental and stretched partials', () => {
    const got = detectPitch(tone(55, [0.08, 0.3, 0.25, 0.2, 0.12, 0.08], 0.0004), SR, DETECT_RANGE.piano.minHz, DETECT_RANGE.piano.maxHz)!;
    expect(got).not.toBeNull();
    // Either the right note or exactly an octave off: the documented limitation.
    const off = Math.abs(cents(got, 55));
    expect(off < 25 || Math.abs(off - 1200) < 25).toBe(true);
  });
  it('lowest piano key A0 (27.5 Hz) pure', () => {
    const got = detectPitch(tone(27.5, pure), SR, DETECT_RANGE.piano.minHz, DETECT_RANGE.piano.maxHz)!;
    expect(Math.abs(cents(got, 27.5))).toBeLessThan(10);
  });
  it('high piano keys (C7 2093 Hz) stay within 10 cents', () => {
    const got = detectPitch(tone(2093, [0.4, 0.1]), SR, DETECT_RANGE.piano.minHz, DETECT_RANGE.piano.maxHz)!;
    expect(Math.abs(cents(got, 2093))).toBeLessThan(10);
  });
  it('guitar defaults still find low E', () => {
    const got = detectPitch(tone(82.41, [0.3, 0.2, 0.1]), 44100, 60, 1200)!;
    expect(Math.abs(cents(got, 82.41))).toBeLessThan(5);
  });
});

describe('piano tracking', () => {
  it('names a middle-register key and its cents with the A4 reference', () => {
    const t = new PitchTracker();
    const f = midiToFreq(60) * Math.pow(2, -12 / 1200); // C4, 12 cents flat
    let r = null;
    for (let i = 0; i < 6; i++) r = t.update(f, PIANO_NOTES, null);
    expect(PIANO_NOTES[r!.string]).toBe(60);
    expect(r!.cents).toBe(-12);
  });
  it('88 keys, A0 to C8', () => {
    expect(PIANO_NOTES.length).toBe(88);
    expect(PIANO_NOTES[0]).toBe(21);
    expect(PIANO_NOTES[87]).toBe(108);
    expect(TUNINGS.find((x) => x.id === 'piano')!.notes).toBe(PIANO_NOTES);
  });
  it('flags low keys and gives lever advice', () => {
    expect(isLowPianoKey(24)).toBe(true);
    expect(isLowPianoKey(60)).toBe(false);
    expect(advisePiano(-12, false).text).toBe('This key is 12 cents flat: tighten the string a little with the tuning lever');
    expect(advisePiano(2, false).state).toBe('in');
  });
});

describe('note names and quena advice', () => {
  it('names both ways with octave', () => {
    expect(noteParts(67)).toEqual({ letter: 'G', solfege: 'Sol', octave: 4 });
    expect(pitchClassName(70, 'solfege')).toBe('La#');
    expect(nearestNote(442, 440)).toEqual({ midi: 69, cents: 8 });
  });
  it('quena advice talks about breath and rolling, not pegs', () => {
    expect(adviseQuena(-20, false).text).toMatch(/blow a little stronger/);
    expect(adviseQuena(20, false).text).toMatch(/blow a little softer/);
    expect(adviseQuena(-20, false).text).not.toMatch(/peg/);
  });
});

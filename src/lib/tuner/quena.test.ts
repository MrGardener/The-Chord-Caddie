import { describe, expect, it } from 'vitest';
import { QUENA_KEYS, describeFingering, detectQuenaKey, quenaKeyPc, quenaLowestMidi, quenaNotes } from './quena';
import { midiName, midiToFreq } from './pitch';

const names = (key: string) => quenaNotes(quenaKeyPc(key)).map((n) => midiName(n.midi));
const holes = (n: { thumb: string; holes: string[] }) => [n.thumb, ...n.holes].map((h) => (h === 'closed' ? '1' : h === 'half' ? 'h' : '0')).join('');

describe('quena chart', () => {
  it('quena in G: G A B C D E F# G, then the overblown octave', () => {
    expect(names('G').slice(0, 8)).toEqual(['G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F#5', 'G5']);
    expect(names('G').slice(8)).toEqual(['A5', 'B5', 'C6', 'D6', 'E6', 'F#6', 'G6']);
  });

  it('first-octave fingerings lift one front finger at a time', () => {
    const notes = quenaNotes(7);
    expect(holes(notes[0])).toBe('1111111'); // G: everything covered
    expect(holes(notes[1])).toBe('1111110');
    expect(holes(notes[3])).toBe('1111000'); // C
    expect(holes(notes[6])).toBe('1000000'); // F#: thumb covered, front open
    expect(holes(notes[7])).toBe('0000000'); // G above: thumb open too
  });

  it('second octave reuses the front fingerings with the thumb half open', () => {
    const notes = quenaNotes(7);
    expect(holes(notes[8])).toBe('h111110'); // A5
    expect(notes[8].overblown).toBe(true);
    expect(notes[14].semis).toBe(24);
  });

  it('other keys transpose the names, not the fingerings', () => {
    expect(names('A').slice(0, 8)).toEqual(['A4', 'B4', 'C#5', 'D5', 'E5', 'F#5', 'G#5', 'A5']);
    expect(names('F').slice(0, 4)).toEqual(['F4', 'G4', 'A4', 'A#4']);
    expect(names('D').slice(0, 3)).toEqual(['D4', 'E4', 'F#4']);
    for (const k of ['A', 'F', 'D']) {
      expect(quenaNotes(quenaKeyPc(k)).map(holes)).toEqual(quenaNotes(7).map(holes));
    }
  });

  it('lowest note is the key', () => {
    expect(quenaLowestMidi(7)).toBe(67);
    expect(quenaLowestMidi(9)).toBe(69);
    expect(quenaLowestMidi(5)).toBe(65);
    expect(quenaLowestMidi(2)).toBe(62);
    for (const k of QUENA_KEYS) {
      const m = quenaLowestMidi(k.pc);
      expect(m % 12).toBe(k.pc);
      expect(m).toBeGreaterThanOrEqual(58);
      expect(m).toBeLessThanOrEqual(69);
    }
  });

  it('describes a fingering in words', () => {
    expect(describeFingering(quenaNotes(7)[0])).toContain('all six front holes covered');
    expect(describeFingering(quenaNotes(7)[2])).toContain('front holes 1 to 4 covered');
  });
});

describe('quena key detection', () => {
  it('names the key from the lowest note', () => {
    expect(detectQuenaKey(midiToFreq(67))).toMatchObject({ name: 'G', pc: 7, cents: 0 });
    expect(detectQuenaKey(392 * 1.01)?.name).toBe('G'); // a bit sharp
    expect(detectQuenaKey(440)?.name).toBe('A');
    expect(detectQuenaKey(midiToFreq(65))?.name).toBe('F');
    expect(detectQuenaKey(midiToFreq(62))?.name).toBe('D');
  });
  it('ignores sounds outside a quena range and respects a different A4', () => {
    expect(detectQuenaKey(80)).toBeNull();
    expect(detectQuenaKey(2000)).toBeNull();
    expect(detectQuenaKey(midiToFreq(67, 442), 442)?.name).toBe('G');
  });
  it('an octave-up reading gives the same key', () => {
    expect(detectQuenaKey(midiToFreq(79))?.name).toBe('G');
  });
});

import { describe, expect, it } from 'vitest';
import { assignFingers, describeShape } from './fingers';
import { guitar } from './guitar';
import { ukulele, charango } from './others';

const fingersFor = (i: { voicing: (n: string) => { frets: (number | null)[] } | null }, n: string) =>
  assignFingers(i.voicing(n)!.frets)!.map((x) => x ?? '-').join('');

describe('finger numbers match the textbook fingerings', () => {
  it('guitar', () => {
    expect(fingersFor(guitar, 'C')).toBe('-32-1-'); // x32010
    expect(fingersFor(guitar, 'G')).toBe('21---3'); // 320003
    expect(fingersFor(guitar, 'D')).toBe('---132'); // xx0232
    expect(fingersFor(guitar, 'Am')).toBe('--231-'); // x02210
    expect(fingersFor(guitar, 'E')).toBe('-231--'); // 022100
    expect(fingersFor(guitar, 'Em')).toBe('-23---'); // 022000
    expect(fingersFor(guitar, 'B7')).toBe('-213-4'); // x21202
    expect(fingersFor(guitar, 'F#m')).toBe('134111'); // barre at 2
    expect(fingersFor(guitar, 'Bm')).toBe('-13421'); // x24432
  });

  it('ukulele', () => {
    expect(fingersFor(ukulele, 'C')).toBe('---3');
    expect(fingersFor(ukulele, 'Am')).toBe('2---');
    expect(fingersFor(ukulele, 'F')).toBe('2-1-');
    expect(fingersFor(ukulele, 'G')).toBe('-132');
  });

  it('charango', () => {
    expect(fingersFor(charango, 'C')).toBe('---3-');
    expect(fingersFor(charango, 'F')).toBe('3-1-2'); // 20101: the open A pair stops a barre
    expect(fingersFor(charango, 'G')).toBe('-1324'); // 02323
  });

  it('never asks for a fifth finger', () => {
    expect(assignFingers([1, 2, 3, 4, 5, 6])).toBeNull();
    expect(assignFingers([1, 3, 3, 2, 1, 1])).toEqual([1, 3, 4, 2, 1, 1]);
    expect(assignFingers([null, 0, 2, 2, 2, 0])).toEqual([null, null, 1, 2, 3, null]); // A: three fingers, no barre
  });
});

describe('instructions in words', () => {
  it('guitar C', () => {
    expect(describeShape(guitar, guitar.voicing('C')!)).toEqual([
      'Index finger (1): 1st fret of the B string',
      'Middle finger (2): 2nd fret of the D string',
      'Ring finger (3): 3rd fret of the A string',
      'Let G string, high E string ring open',
      "Don't play the low E string (×)",
      'Strum from the A string down',
    ]);
  });

  it('barre chords and charango pairs', () => {
    expect(describeShape(guitar, guitar.voicing('F#m')!)[0]).toBe(
      'Index finger (1): lay it flat across the 2nd fret, from the low E string to the high E string (a barre)',
    );
    expect(describeShape(charango, charango.voicing('C')!)).toEqual([
      'Ring finger (3): 3rd fret of the 2nd pair (A)',
      'Let 5th pair (G), 4th pair (C), 3rd pair (E), 1st pair (E) ring open',
      'Strum all the strings',
    ]);
  });
});

// Ukulele and charango chord shapes, found from their tunings.
import type { Instrument } from './types';
import { voicer } from './search';

export const ukulele: Instrument = {
  id: 'ukulele',
  name: 'Ukulele',
  stringNames: ['G', 'C', 'E', 'A'],
  stringLabels: ['G string', 'C string', 'E string', 'A string'],
  tuning: [67, 60, 64, 69],
  voicing: voicer([67, 60, 64, 69]),
};

/** Five double courses (10 strings). A diagram dot means: press both strings of that pair. */
export const charango: Instrument = {
  id: 'charango',
  name: 'Charango',
  stringNames: ['G', 'C', 'E', 'A', 'E'],
  stringLabels: ['5th pair (G)', '4th pair (C)', '3rd pair (E)', '2nd pair (A)', '1st pair (E)'],
  doubled: true,
  tuning: [67, 72, 64, 69, 76],
  voicing: voicer([67, 72, 64, 69, 76]),
};

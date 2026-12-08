// Tunings as MIDI notes, in the order the strings are shown (low / 5th course first).
export type TunerInstrument = 'guitar' | 'ukulele' | 'charango';

export interface Tuning { id: string; instrument: TunerInstrument; name: string; notes: number[] }

export const TUNER_INSTRUMENTS: { id: TunerInstrument; name: string }[] = [
  { id: 'guitar', name: 'Guitar' },
  { id: 'ukulele', name: 'Ukulele' },
  { id: 'charango', name: 'Charango' },
];

export const TUNINGS: Tuning[] = [
  { id: 'standard', instrument: 'guitar', name: 'Standard (E A D G B E)', notes: [40, 45, 50, 55, 59, 64] },
  { id: 'drop-d', instrument: 'guitar', name: 'Drop D (D A D G B E)', notes: [38, 45, 50, 55, 59, 64] },
  { id: 'half-down', instrument: 'guitar', name: 'Half-Step Down (Eb Ab Db Gb Bb Eb)', notes: [39, 44, 49, 54, 58, 63] },
  { id: 'open-g', instrument: 'guitar', name: 'Open G (D G D G B D)', notes: [38, 43, 50, 55, 59, 62] },
  { id: 'open-d', instrument: 'guitar', name: 'Open D (D A D F# A D)', notes: [38, 45, 50, 54, 57, 62] },
  { id: 'dadgad', instrument: 'guitar', name: 'DADGAD (D A D G A D)', notes: [38, 45, 50, 55, 57, 62] },

  { id: 'uke-standard', instrument: 'ukulele', name: 'Standard (G C E A, high G)', notes: [67, 60, 64, 69] },
  { id: 'uke-low-g', instrument: 'ukulele', name: 'Low G (G C E A)', notes: [55, 60, 64, 69] },
  { id: 'uke-baritone', instrument: 'ukulele', name: 'Baritone (D G B E)', notes: [50, 55, 59, 64] },
  { id: 'uke-d', instrument: 'ukulele', name: 'D tuning (A D F# B)', notes: [69, 62, 66, 71] },

  // Charango: five double courses. The middle course is an octave pair (E5 + E4), so both are listed.
  { id: 'charango', instrument: 'charango', name: 'Standard (G C E A E)', notes: [67, 72, 76, 64, 69, 76] },
];

export const tuningsFor = (instrument: TunerInstrument) => TUNINGS.filter((t) => t.instrument === instrument);

// Tunings as MIDI notes, in the order the strings are shown (low / 5th course first).
export type TunerInstrument = 'guitar' | 'ukulele' | 'charango' | 'piano' | 'quena' | 'any';

export interface Tuning { id: string; instrument: TunerInstrument; name: string; notes: number[] }

export const TUNER_INSTRUMENTS: { id: TunerInstrument; name: string }[] = [
  { id: 'guitar', name: 'Guitar' },
  { id: 'ukulele', name: 'Ukulele' },
  { id: 'charango', name: 'Charango' },
  { id: 'piano', name: 'Piano' },
  { id: 'quena', name: 'Quena' },
  { id: 'any', name: 'Any instrument' },
];

const range = (lo: number, hi: number) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);

/** The 88 piano keys, A0 (MIDI 21) to C8 (MIDI 108). */
export const PIANO_NOTES = range(21, 108);
/** Notes the note finder can name: roughly C1 to C9 is unrealistic for a phone mic, so E1 to B7. */
export const ANY_NOTES = range(28, 107);

/**
 * Search range per instrument for autocorrelation (Hz). Phones and plain autocorrelation cannot do
 * the full range of a piano reliably, so each instrument gets a sensible window.
 */
export const DETECT_RANGE: Record<TunerInstrument, { minHz: number; maxHz: number }> = {
  guitar: { minHz: 60, maxHz: 1200 },
  ukulele: { minHz: 60, maxHz: 1200 },
  charango: { minHz: 60, maxHz: 1200 },
  piano: { minHz: 26, maxHz: 4300 },
  quena: { minHz: 250, maxHz: 2400 },
  any: { minHz: 40, maxHz: 2200 },
};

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

  { id: 'piano', instrument: 'piano', name: 'Piano, all 88 keys (A4 = 440)', notes: PIANO_NOTES },
  // The quena's notes depend on its key, which is stored separately; this entry only picks the view.
  { id: 'quena', instrument: 'quena', name: 'Quena', notes: range(55, 96) },
  { id: 'any', instrument: 'any', name: 'Any instrument (note finder)', notes: ANY_NOTES },
];

export const tuningsFor = (instrument: TunerInstrument) => TUNINGS.filter((t) => t.instrument === instrument);

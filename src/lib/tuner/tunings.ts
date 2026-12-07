// Guitar tunings as MIDI notes, low string first.
export interface Tuning { id: string; name: string; notes: number[] }

export const TUNINGS: Tuning[] = [
  { id: 'standard', name: 'Standard (E A D G B E)', notes: [40, 45, 50, 55, 59, 64] },
  { id: 'drop-d', name: 'Drop D (D A D G B E)', notes: [38, 45, 50, 55, 59, 64] },
  { id: 'half-down', name: 'Half-Step Down (Eb Ab Db Gb Bb Eb)', notes: [39, 44, 49, 54, 58, 63] },
  { id: 'open-g', name: 'Open G (D G D G B D)', notes: [38, 43, 50, 55, 59, 62] },
  { id: 'open-d', name: 'Open D (D A D F# A D)', notes: [38, 45, 50, 54, 57, 62] },
  { id: 'dadgad', name: 'DADGAD (D A D G A D)', notes: [38, 45, 50, 55, 57, 62] },
];

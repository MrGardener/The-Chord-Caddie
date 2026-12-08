// The seam for future instruments: a diagram only needs strings and a fingering.

/** Fret per string, lowest string first. 0 = open, null = muted. */
export interface Fingering {
  frets: (number | null)[];
  barre?: number; // fret of a full barre, if any
  /** Finger per string when it differs from the usual assignment (e.g. a one-finger barre). */
  fingers?: (number | null)[];
}

export interface Instrument {
  id: string;
  name: string;
  stringNames: string[];
  /** Names used in instructions, e.g. "low E string" or "3rd pair (E)". */
  stringLabels?: string[];
  /** Strings come in pairs (courses), drawn as double lines. */
  doubled?: boolean;
  /** Open-string pitches (MIDI), lowest string first. */
  tuning: number[];
  /** Low strings may be left out of a strum (guitar), so easy shapes can use only the top strings. */
  skipLowStrings?: boolean;
  voicing(chordName: string): Fingering | null;
}

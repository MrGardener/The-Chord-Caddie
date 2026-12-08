// The seam for future instruments: a diagram only needs strings and a fingering.

/** Fret per string, lowest string first. 0 = open, null = muted. */
export interface Fingering {
  frets: (number | null)[];
  barre?: number; // fret of a full barre, if any
}

export interface Instrument {
  id: string;
  name: string;
  stringNames: string[];
  /** Names used in instructions, e.g. "low E string" or "3rd pair (E)". */
  stringLabels?: string[];
  /** Strings come in pairs (courses), drawn as double lines. */
  doubled?: boolean;
  voicing(chordName: string): Fingering | null;
}

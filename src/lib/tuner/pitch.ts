// Real-time pitch detection by autocorrelation, plus note / cents helpers.
import { SHARP_NAMES } from '../theory/chord';

/**
 * Fundamental frequency of a mono buffer, or null when it is too quiet or unclear.
 * Autocorrelation, skipping past the first dip, refined with parabolic interpolation.
 */
export function detectPitch(buf: Float32Array, sampleRate: number, minHz = 60, maxHz = 1200): number | null {
  const n = buf.length;
  let rms = 0;
  for (let i = 0; i < n; i++) rms += buf[i] * buf[i];
  if (Math.sqrt(rms / n) < 0.01) return null;

  const minLag = Math.floor(sampleRate / maxHz);
  const maxLag = Math.min(Math.ceil(sampleRate / minHz), n - 1);
  const corr = new Float32Array(maxLag + 2);
  // Only lag 0 (for the strength test) and the lags we actually search are needed.
  const lags = [0];
  for (let lag = Math.max(1, minLag - 1); lag <= maxLag + 1; lag++) lags.push(lag);
  for (const lag of lags) {
    let sum = 0;
    for (let i = 0; i + lag < n; i++) sum += buf[i] * buf[i + lag];
    corr[lag] = (sum * n) / (n - lag); // undo the shrinking overlap so low notes are not pulled sharp
  }

  let lag = minLag;
  while (lag < maxLag && corr[lag] > corr[lag + 1]) lag++; // walk down the first slope
  let best = -1;
  let bestVal = -Infinity;
  for (let l = lag; l <= maxLag; l++) {
    if (corr[l] > bestVal) { bestVal = corr[l]; best = l; }
  }
  if (best <= 0 || bestVal < corr[0] * 0.3) return null;

  // Prefer the shortest lag that is nearly as strong (avoids octave-low errors).
  for (let l = lag; l < best; l++) {
    if (corr[l] > corr[l - 1] && corr[l] >= corr[l + 1] && corr[l] > bestVal * 0.9) { best = l; break; }
  }

  const a = corr[best - 1], b = corr[best], c = corr[best + 1];
  const denom = a - 2 * b + c;
  const shift = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
  return sampleRate / (best + shift);
}

/** `a4` is the pitch of A4 in Hz (440 unless the instrument is tuned to another reference). */
export const midiToFreq = (m: number, a4 = 440) => a4 * Math.pow(2, (m - 69) / 12);
export const freqToMidi = (f: number, a4 = 440) => 69 + 12 * Math.log2(f / a4);
export const midiName = (m: number) => SHARP_NAMES[((Math.round(m) % 12) + 12) % 12] + (Math.floor(Math.round(m) / 12) - 1);

const SOLFEGE_NAMES = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
export type NoteNaming = 'letters' | 'solfege';

/** A note's name in both namings, plus its octave (A4 = 440 Hz is MIDI 69). */
export function noteParts(midi: number): { letter: string; solfege: string; octave: number } {
  const m = Math.round(midi);
  const pc = ((m % 12) + 12) % 12;
  return { letter: SHARP_NAMES[pc], solfege: SOLFEGE_NAMES[pc], octave: Math.floor(m / 12) - 1 };
}

/** Name without octave in the chosen naming, e.g. "Sol#". */
export const pitchClassName = (midi: number, naming: NoteNaming = 'letters') => noteParts(midi)[naming === 'solfege' ? 'solfege' : 'letter'];

/** Nearest note to a frequency, with how far off it is. */
export function nearestNote(freq: number, a4 = 440): { midi: number; cents: number } {
  const m = freqToMidi(freq, a4);
  const midi = Math.round(m);
  return { midi, cents: Math.round((m - midi) * 100) };
}

export interface Reading {
  freq: number;
  note: string; // nearest note, e.g. "A2"
  string: number; // index into the tuning
  cents: number; // against the target string, -50..50 shown on the needle
}

/** Match a frequency against a tuning. `lockedString` forces the target. */
export function readTuning(freq: number, tuning: number[], lockedString: number | null): Reading {
  const m = freqToMidi(freq);
  let string = lockedString ?? 0;
  if (lockedString === null) {
    let bestDist = Infinity;
    tuning.forEach((t, i) => {
      const d = Math.abs(m - t);
      if (d < bestDist) { bestDist = d; string = i; }
    });
  }
  return { freq, note: midiName(m), string, cents: Math.round((m - tuning[string]) * 100) };
}

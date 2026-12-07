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
  for (let lag = 0; lag <= maxLag + 1; lag++) {
    let sum = 0;
    for (let i = 0; i + lag < n; i++) sum += buf[i] * buf[i + lag];
    corr[lag] = sum;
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

export const midiToFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
export const freqToMidi = (f: number) => 69 + 12 * Math.log2(f / 440);
export const midiName = (m: number) => SHARP_NAMES[((Math.round(m) % 12) + 12) % 12] + (Math.floor(Math.round(m) / 12) - 1);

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

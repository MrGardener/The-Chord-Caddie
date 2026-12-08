// Strumming patterns: one stroke per eighth-note slot.
import type { Line } from './parse/chart';

/** D down, U up, - rest (let the strings ring), x muted "chuck". */
export type Stroke = 'D' | 'U' | '-' | 'x';
export type Meter = '4/4' | '3/4' | '6/8';

export const METERS: Meter[] = ['4/4', '3/4', '6/8'];
export const SLOTS: Record<Meter, number> = { '4/4': 8, '3/4': 6, '6/8': 6 };

export interface StrumPattern {
  id: string;
  name: string;
  hint: string;
  meter: Meter;
  strokes: string;
}

export const PATTERNS: StrumPattern[] = [
  { id: 'downs', name: 'All downs', hint: 'One strum on every beat. Start here.', meter: '4/4', strokes: 'D-D-D-D-' },
  { id: 'down-up', name: 'Down-up', hint: 'Keep your hand swinging: down on the beat, up in between.', meter: '4/4', strokes: 'DUDUDUDU' },
  { id: 'folk', name: 'Folk / pop', hint: 'The one most songs fit. Keep your hand moving, skip the strums marked with a dot.', meter: '4/4', strokes: 'D-DU-UDU' },
  { id: 'ballad', name: 'Ballad', hint: 'Slow and gentle: two strong downs, then a down-up to finish.', meter: '4/4', strokes: 'D-D-DUDU' },
  { id: 'chuck', name: 'Chuck', hint: 'On the ✕ slap the strings with your hand to mute them.', meter: '4/4', strokes: 'D-xUD-xU' },
  { id: 'waltz', name: 'Waltz (3/4)', hint: 'Three beats to a bar: a big down, then two lighter strums.', meter: '3/4', strokes: 'D-DUDU' },
  { id: 'six-eight', name: 'Slow 6/8', hint: 'Two big beats per bar, each one rocking down-up.', meter: '6/8', strokes: 'D-UD-U' },
];

const CUSTOM = 'custom:';

export function isValidStrokes(meter: Meter, strokes: string): boolean {
  return strokes.length === SLOTS[meter] && /^[DUx-]+$/.test(strokes);
}

export function customRef(meter: Meter, strokes: string): string {
  return `${CUSTOM}${meter}:${strokes}`;
}

/** Resolve a built-in id or a 'custom:<meter>:<strokes>' reference. Null if unknown or malformed. */
export function getPattern(ref: string | undefined): StrumPattern | null {
  if (!ref) return null;
  const built = PATTERNS.find((p) => p.id === ref);
  if (built) return built;
  if (!ref.startsWith(CUSTOM)) return null;
  const [meter, strokes] = ref.slice(CUSTOM.length).split(':');
  if (!METERS.includes(meter as Meter) || !strokes || !isValidStrokes(meter as Meter, strokes)) return null;
  return { id: ref, name: 'My pattern', hint: 'Your own pattern.', meter: meter as Meter, strokes };
}

/** Labels under each slot: 1 & 2 & … for 4/4 and 3/4, 1 2 3 4 5 6 for 6/8. */
export function counts(meter: Meter): string[] {
  if (meter === '6/8') return ['1', '2', '3', '4', '5', '6'];
  return Array.from({ length: SLOTS[meter] }, (_, i) => (i % 2 === 0 ? String(i / 2 + 1) : '&'));
}

/** True for slots that start a main beat (1 2 3 4, or 1 and 4 in 6/8). */
export function isBeatSlot(meter: Meter, slot: number): boolean {
  return meter === '6/8' ? slot % 3 === 0 : slot % 2 === 0;
}

/**
 * Milliseconds per slot. bpm counts quarter notes in 4/4 and 3/4 (two slots each)
 * and dotted quarters in 6/8 (three slots each).
 */
export function slotMs(meter: Meter, bpm: number): number {
  const perBeat = meter === '6/8' ? 3 : 2;
  return 60000 / Math.max(1, bpm) / perBeat;
}

/** Which slot is sounding after `elapsedMs`, counted from the first slot with no drift. */
export function slotAt(elapsedMs: number, meter: Meter, bpm: number): number {
  const n = SLOTS[meter];
  const k = Math.floor(Math.max(0, elapsedMs) / slotMs(meter, bpm));
  return k % n;
}

export const DEFAULT_BPM = 80;
export const MIN_BPM = 40;
export const MAX_BPM = 200;
export const clampBpm = (n: number) => Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(n)));

/** Average tempo from recent tap times (ms); null with fewer than two taps. Uses the last four taps. */
export function tapTempo(taps: number[]): number | null {
  const t = taps.slice(-4);
  if (t.length < 2) return null;
  const avg = (t[t.length - 1] - t[0]) / (t.length - 1);
  return avg > 0 ? clampBpm(60000 / avg) : null;
}

/** Guess a pattern from what the chart says about its rhythm. */
export function suggestPattern(lines: Pick<Line, 'text' | 'kind'>[]): string {
  const text = lines.map((l) => l.text).join('\n');
  const named = /^\s*\(?\s*(?:ritmo|rhythm|strum|rasgueo)\s*:\s*(.+)$/im.exec(text);
  if (named) {
    const w = named[1].toLowerCase();
    if (/vals|waltz|3\s*\/\s*4/.test(w)) return 'waltz';
    if (/6\s*\/\s*8/.test(w)) return 'six-eight';
    if (/balada|ballad/.test(w)) return 'ballad';
    if (/folk|pop/.test(w)) return 'folk';
    if (/chuck/.test(w)) return 'chuck';
  }
  if (/\bwaltz\b|\bvals\b|\b3\s*\/\s*4\b/i.test(text)) return 'waltz';
  if (/\b6\s*\/\s*8\b/.test(text)) return 'six-eight';
  return 'downs';
}

export interface StrumPrefs { pattern: string; bpm: number; sections?: Record<string, string> }

/** The pattern ref in force for a section (by section key), falling back to the song's own. */
export function activePatternRef(prefs: StrumPrefs | undefined, lines: Pick<Line, 'text' | 'kind'>[], sectionKeyName?: string): string {
  const own = sectionKeyName ? prefs?.sections?.[sectionKeyName] : undefined;
  if (own && getPattern(own)) return own;
  const song = prefs?.pattern;
  return song && getPattern(song) ? song : suggestPattern(lines);
}

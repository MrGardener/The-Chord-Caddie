// Voice helpers: steady sung notes from a stream of pitch readings, voice range text, the best
// transpose for a sung span, and whether a sung note fits the chord being played.
import { Chord, ChordNaming, SHARP_NAMES, parseChord } from './theory/chord';
import { Key, steps } from './theory/key';
import { chordTones } from '../instruments/search';

export const VOICE_MIN_HZ = 80;
export const VOICE_MAX_HZ = 1100;

export interface VoiceRange { low: number; high: number }
/** A note held steadily for a while. `midi` is fractional (cents are kept). */
export interface VoiceNote { midi: number; startMs: number; endMs: number }

const freqToMidi = (f: number) => 69 + 12 * Math.log2(f / 440);

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? s[(n - 1) >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

export interface SteadyOptions {
  /** A note must be held this long to count. */
  minMs: number;
  /** How far (semitones) a frame may stray from the note and still belong to it. */
  tolerance: number;
  /** Frames that do not fit (or are silent) for this long end the note. */
  gapMs: number;
}
export const DEFAULT_STEADY: SteadyOptions = { minMs: 150, tolerance: 0.75, gapMs: 120 };

interface Segment { samples: number[]; startMs: number; lastMs: number }

/**
 * Turns pitch readings (one per frame, null = no clear pitch) into steady notes. Frames outside the
 * singing range, wobbly frames and short blips are ignored; vibrato and a single stray frame are not.
 */
export class SteadyTracker {
  private seg: Segment | null = null;
  private stray: { t: number; midi: number }[] = [];
  private opts: SteadyOptions;

  constructor(opts: Partial<SteadyOptions> = {}) {
    this.opts = { ...DEFAULT_STEADY, ...opts };
  }

  reset(): void { this.seg = null; this.stray = []; }

  /** Feed one frame. `finished` is a note that just ended (and lasted long enough). */
  push(t: number, freq: number | null): { current: { midi: number; ms: number } | null; finished: VoiceNote | null } {
    const o = this.opts;
    let finished: VoiceNote | null = null;
    const usable = freq !== null && freq >= VOICE_MIN_HZ && freq <= VOICE_MAX_HZ;
    if (!usable) {
      if (this.seg && t - this.seg.lastMs > o.gapMs) finished = this.close();
      return { current: this.current(), finished };
    }
    const midi = freqToMidi(freq);
    if (!this.seg) {
      this.seg = { samples: [midi], startMs: t, lastMs: t };
      return { current: this.current(), finished };
    }
    const recent = this.seg.samples.slice(-15);
    const fits = Math.abs(midi - median(recent)) <= o.tolerance && Math.abs(midi - median(this.seg.samples)) <= o.tolerance * 1.6;
    if (fits) {
      this.seg.samples.push(midi);
      this.seg.lastMs = t;
      this.stray = [];
    } else {
      this.stray.push({ t, midi });
      if (t - this.stray[0].t >= o.gapMs || t - this.seg.lastMs > o.gapMs) {
        const strays = this.stray;
        finished = this.close();
        const keep = strays.filter((s) => Math.abs(s.midi - midi) <= o.tolerance);
        this.seg = { samples: keep.map((s) => s.midi), startMs: keep[0].t, lastMs: t };
      }
    }
    return { current: this.current(), finished };
  }

  /** Ends the note in progress (call when the stream stops). */
  flush(): VoiceNote | null { return this.seg ? this.close() : null; }

  private close(): VoiceNote | null {
    const s = this.seg;
    this.seg = null;
    this.stray = [];
    if (!s || s.lastMs - s.startMs < this.opts.minMs || s.samples.length < 3) return null;
    return { midi: median(s.samples), startMs: s.startMs, endMs: s.lastMs };
  }

  /** The note being held now (needs a few steady frames), with how long it has been held. */
  private current(): { midi: number; ms: number } | null {
    const s = this.seg;
    if (!s || s.samples.length < 3) return null;
    return { midi: median(s.samples), ms: s.lastMs - s.startMs };
  }
}

/** Steady notes in a whole recording of `{t, freq}` frames. */
export function extractSteadyNotes(frames: { t: number; freq: number | null }[], opts: Partial<SteadyOptions> = {}): VoiceNote[] {
  const tr = new SteadyTracker(opts);
  const out: VoiceNote[] = [];
  for (const f of frames) {
    const r = tr.push(f.t, f.freq);
    if (r.finished) out.push(r.finished);
  }
  const last = tr.flush();
  if (last) out.push(last);
  return out;
}

/**
 * Lowest and highest notes really sung (whole semitones). A note only counts at the edges if it was
 * held a while or sung more than once, so one stray reading cannot stretch the span.
 */
export function sungSpan(notes: VoiceNote[]): VoiceRange | null {
  if (!notes.length) return null;
  const solid = notes.filter((n, i) =>
    n.endMs - n.startMs >= 300 || notes.some((m, j) => j !== i && Math.abs(m.midi - n.midi) <= 1));
  const use = solid.length ? solid : notes;
  const ms = use.map((n) => Math.round(n.midi));
  return { low: Math.min(...ms), high: Math.max(...ms) };
}

// ---- Naming and describing ----

const SOLFEGE_SHARP = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];

/** "G2" or "Sol2" for a midi note. */
export function noteLabel(midi: number, naming: ChordNaming = 'letters'): string {
  const m = Math.round(midi);
  const pc = ((m % 12) + 12) % 12;
  return (naming === 'solfege' ? SOLFEGE_SHARP[pc] : SHARP_NAMES[pc]) + (Math.floor(m / 12) - 1);
}

/** Both namings together, the chosen one first: "G2 (Sol2)". */
export function noteLabelBoth(midi: number, naming: ChordNaming = 'letters'): string {
  const other: ChordNaming = naming === 'letters' ? 'solfege' : 'letters';
  return `${noteLabel(midi, naming)} (${noteLabel(midi, other)})`;
}

export type VoiceType = 'bass' | 'baritone' | 'tenor' | 'alto' | 'mezzo-soprano' | 'soprano';
const TYPES: { type: VoiceType; center: number; article: string }[] = [
  { type: 'bass', center: 49, article: 'a' },
  { type: 'baritone', center: 54, article: 'a' },
  { type: 'tenor', center: 59, article: 'a' },
  { type: 'alto', center: 64, article: 'an' },
  { type: 'mezzo-soprano', center: 68, article: 'a' },
  { type: 'soprano', center: 72, article: 'a' },
];

/** Plain-language sentence for a stored range, for example "about G2 to D4, like a baritone". */
export function describeRange(r: VoiceRange, naming: ChordNaming = 'letters'): { type: VoiceType; text: string } {
  const center = (r.low + r.high) / 2;
  const t = TYPES.reduce((best, c) => (Math.abs(c.center - center) < Math.abs(best.center - center) ? c : best));
  return { type: t.type, text: `about ${noteLabel(r.low, naming)} to ${noteLabel(r.high, naming)} — like ${t.article} ${t.type}` };
}

// ---- Best transpose ----

/** Moves are kept inside -6..+6 semitones. */
export function wrapShift(n: number): number {
  let x = ((n % 12) + 12) % 12;
  if (x > 6) x -= 12;
  return x;
}

export interface TransposeResult {
  /** Semitones to move the song (-6..+6). */
  shift: number;
  /** Semitones of the sung span still outside the range after the move (0 = fits). */
  overflow: number;
  fits: boolean;
  /** Comfort margin (semitones kept clear of each end of the range) the result respects. */
  margin: number;
}

/**
 * The move that best fits the sung span inside the stored range. Prefers a result that keeps a small
 * margin from both ends, then any that fits; a span wider than the range gives the smallest overflow.
 * Ties go to the smaller move, then to the one that sits the span closest to the middle of the range.
 */
export function bestTranspose(span: VoiceRange, range: VoiceRange, margins: number[] = [1, 0]): TransposeResult {
  const cands: number[] = [];
  for (let s = -6; s <= 6; s++) cands.push(s);
  const centerGap = (s: number) => Math.abs((span.low + span.high) / 2 + s - (range.low + range.high) / 2);
  const overflowAt = (s: number, margin: number) =>
    Math.max(0, range.low + margin - (span.low + s)) + Math.max(0, span.high + s - (range.high - margin));
  const order = (a: number, b: number) => Math.abs(a) - Math.abs(b) || centerGap(a) - centerGap(b) || a - b;

  for (const margin of margins) {
    const ok = cands.filter((s) => overflowAt(s, margin) === 0).sort(order);
    if (ok.length) return { shift: ok[0], overflow: 0, fits: true, margin };
  }
  const sorted = [...cands].sort((a, b) => overflowAt(a, 0) - overflowAt(b, 0) || order(a, b));
  return { shift: sorted[0], overflow: overflowAt(sorted[0], 0), fits: false, margin: 0 };
}

// ---- Does the sung note fit? ----

export type Fit = 'chord' | 'scale' | 'outside';

/** Pitch classes that sound right over a chord: its tones, the slash bass and common extensions. */
export function chordNotes(c: Chord): number[] {
  const set = new Set(chordTones(c));
  if (c.bass !== undefined) set.add(c.bass);
  if (c.extended) {
    if (/9|add2/.test(c.suffix)) set.add((c.root + 2) % 12);
    if (/11|add4/.test(c.suffix)) set.add((c.root + 5) % 12);
    if (/13/.test(c.suffix)) set.add((c.root + 9) % 12);
  }
  return [...set];
}

/** Pitch classes of the key's scale (minor also allows the raised seventh). */
export function scaleNotes(k: Key): number[] {
  const pcs = steps(k.mode).map((s) => (k.tonic + s) % 12);
  if (k.mode === 'minor') pcs.push((k.tonic + 11) % 12);
  return pcs;
}

export interface FitResult { fit: Fit; pc: number; cents: number }

/**
 * Compares a sung note with the chords being played (any of them may be right) and the key.
 * `chord` = a chord tone, `scale` = in the key but not in the chord, `outside` = neither.
 */
export function classifyNote(midi: number, chords: (Chord | string | null)[], key: Key | null): FitResult {
  const m = Math.round(midi);
  const pc = ((m % 12) + 12) % 12;
  const cents = Math.round((midi - m) * 100);
  for (const c of chords) {
    const chord = typeof c === 'string' ? parseChord(c) : c;
    if (chord && chordNotes(chord).includes(pc)) return { fit: 'chord', pc, cents };
  }
  if (key && scaleNotes(key).includes(pc)) return { fit: 'scale', pc, cents };
  return { fit: 'outside', pc, cents };
}

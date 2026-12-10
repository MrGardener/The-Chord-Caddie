import { describe, expect, it } from 'vitest';
import { parseChord } from './theory/chord';
import {
  SteadyTracker, bestTranspose, classifyNote, describeRange, extractSteadyNotes, noteLabel, noteLabelBoth, sungSpan, wrapShift,
} from './voice';

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
/** Frames every 20 ms from `from` for `ms`, at a midi pitch (or silence). */
function tone(from: number, ms: number, midi: number | null, wobble = 0) {
  const out: { t: number; freq: number | null }[] = [];
  for (let t = from; t < from + ms; t += 20) out.push({ t, freq: midi === null ? null : hz(midi + wobble * Math.sin(t / 30)) });
  return out;
}

describe('steady notes', () => {
  it('finds two held notes separated by silence', () => {
    const frames = [...tone(0, 500, 55), ...tone(500, 200, null), ...tone(700, 400, 60)];
    const notes = extractSteadyNotes(frames);
    expect(notes.map((n) => Math.round(n.midi))).toEqual([55, 60]);
  });

  it('ignores blips shorter than 150 ms', () => {
    const frames = [...tone(0, 100, 55), ...tone(100, 300, null), ...tone(400, 500, 60)];
    expect(extractSteadyNotes(frames).map((n) => Math.round(n.midi))).toEqual([60]);
  });

  it('keeps a note with vibrato as one note', () => {
    const notes = extractSteadyNotes(tone(0, 1000, 62, 0.4));
    expect(notes).toHaveLength(1);
    expect(notes[0].midi).toBeCloseTo(62, 0);
  });

  it('survives one stray octave frame', () => {
    const frames = tone(0, 600, 57);
    frames[10] = { t: frames[10].t, freq: hz(69) };
    expect(extractSteadyNotes(frames).map((n) => Math.round(n.midi))).toEqual([57]);
  });

  it('ignores pitches outside 80-1100 Hz', () => {
    const frames = [...tone(0, 500, 30), ...tone(500, 500, 100)];
    expect(extractSteadyNotes(frames)).toEqual([]);
  });

  it('splits a quick change of note', () => {
    const notes = extractSteadyNotes([...tone(0, 400, 55), ...tone(400, 400, 59)]);
    expect(notes.map((n) => Math.round(n.midi))).toEqual([55, 59]);
  });

  it('reports the current note and how long it was held', () => {
    const tr = new SteadyTracker();
    let last: ReturnType<SteadyTracker['push']> | undefined;
    for (const f of tone(0, 1600, 48)) last = tr.push(f.t, f.freq);
    expect(Math.round(last!.current!.midi)).toBe(48);
    expect(last!.current!.ms).toBeGreaterThan(1400);
  });
});

describe('sung span', () => {
  const n = (midi: number, ms = 500, at = 0) => ({ midi, startMs: at, endMs: at + ms });
  it('uses lowest and highest solid notes', () => {
    expect(sungSpan([n(55), n(60), n(64)])).toEqual({ low: 55, high: 64 });
  });
  it('drops a single short stray note at the edge', () => {
    expect(sungSpan([n(55), n(60), n(83, 160)])).toEqual({ low: 55, high: 60 });
  });
  it('keeps a short note that was sung twice', () => {
    expect(sungSpan([n(55), n(66, 160), n(66, 170, 1000)])).toEqual({ low: 55, high: 66 });
  });
  it('is null with no notes', () => expect(sungSpan([])).toBeNull());
});

describe('range description', () => {
  it('names notes in both namings', () => {
    expect(noteLabel(43)).toBe('G2');
    expect(noteLabel(43, 'solfege')).toBe('Sol2');
    expect(noteLabelBoth(43, 'solfege')).toBe('Sol2 (G2)');
  });
  it('calls a G2 to D4 range baritone', () => {
    const d = describeRange({ low: 43, high: 62 });
    expect(d.type).toBe('baritone');
    expect(d.text).toBe('about G2 to D4 — like a baritone');
  });
  it('picks the other types', () => {
    expect(describeRange({ low: 40, high: 62 }).type).toBe('bass');
    expect(describeRange({ low: 50, high: 71 }).type).toBe('tenor');
    expect(describeRange({ low: 55, high: 76 }).type).toBe('alto');
    expect(describeRange({ low: 60, high: 79 }).type).toBe('mezzo-soprano');
    expect(describeRange({ low: 64, high: 84 }).type).toBe('soprano');
  });
});

describe('best transpose', () => {
  const range = { low: 43, high: 62 }; // G2-D4
  it('does not move a song that already fits with room', () => {
    expect(bestTranspose({ low: 48, high: 58 }, range)).toMatchObject({ shift: 0, fits: true, margin: 1 });
  });
  it('moves up when the song is too low', () => {
    const r = bestTranspose({ low: 40, high: 55 }, range);
    expect(r.fits).toBe(true);
    expect(r.shift).toBeGreaterThanOrEqual(3);
    expect(r.shift).toBeLessThanOrEqual(4);
  });
  it('moves down when the song is too high', () => {
    const r = bestTranspose({ low: 52, high: 68 }, range);
    expect(r.fits).toBe(true);
    expect(r.shift).toBe(-6);
  });
  it('accepts a touching fit when no margin is possible', () => {
    // 18 semitones wide fits the 19-wide range only without margin.
    expect(bestTranspose({ low: 43, high: 61 }, range)).toMatchObject({ shift: 0, fits: true, margin: 0 });
  });
  it('minimizes overflow when the span is wider than the range', () => {
    const r = bestTranspose({ low: 40, high: 66 }, range);
    expect(r.fits).toBe(false);
    expect(r.overflow).toBe(7);
  });
  it('prefers the smaller move on a tie and stays within -6..+6', () => {
    const r = bestTranspose({ low: 20, high: 30 }, range);
    expect(Math.abs(r.shift)).toBeLessThanOrEqual(6);
    expect(r.shift).toBe(6);
    // same fit at +2 and -2? the smaller move wins
    const t = bestTranspose({ low: 47, high: 57 }, { low: 45, high: 59 }, [0]);
    expect(t.shift).toBe(0);
  });
  it('picks the more centered of two equal moves', () => {
    // Span 10 wide in range 12 wide, margin 0: +/-1 fit... shift 0 fits so 0.
    const a = bestTranspose({ low: 40, high: 50 }, { low: 41, high: 53 }, [0]);
    expect(a.shift).toBe(1);
  });
  it('wraps shifts', () => {
    expect(wrapShift(7)).toBe(-5);
    expect(wrapShift(-7)).toBe(5);
    expect(wrapShift(14)).toBe(2);
    expect(wrapShift(0)).toBe(0);
  });
});

describe('does the note fit the chord', () => {
  const C = parseChord('C')!;
  const key = { tonic: 0, mode: 'major' as const };
  it('chord tone', () => expect(classifyNote(64, [C], key).fit).toBe('chord')); // E over C
  it('scale tone that is not in the chord', () => expect(classifyNote(62, [C], key).fit).toBe('scale')); // D over C
  it('outside the key', () => expect(classifyNote(61, [C], key).fit).toBe('outside')); // C#
  it('uses the seventh', () => expect(classifyNote(70, [parseChord('C7')!], key).fit).toBe('chord'));
  it('knows solfege chord text and extensions', () => {
    expect(classifyNote(64, ['Lam'], { tonic: 9, mode: 'minor' }).fit).toBe('chord');
    expect(classifyNote(62, [parseChord('Cadd9')!], key).fit).toBe('chord');
  });
  it('minor keys allow the raised seventh', () => expect(classifyNote(68, [parseChord('Am')!], { tonic: 9, mode: 'minor' }).fit).toBe('scale'));
  it('accepts any of several chords', () => expect(classifyNote(67, [C, parseChord('G')!], key).fit).toBe('chord'));
  it('works without a chord or a key', () => {
    expect(classifyNote(60, [], key).fit).toBe('scale');
    expect(classifyNote(61, [C], null).fit).toBe('outside');
  });
  it('reports cents off the note', () => expect(classifyNote(60.3, [C], key).cents).toBe(30));
});

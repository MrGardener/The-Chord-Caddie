import { describe, expect, it } from 'vitest';
import {
  PATTERNS, SLOTS, activePatternRef, clampBpm, counts, customRef, getPattern, isValidStrokes,
  slotAt, slotMs, suggestPattern, tapTempo,
} from './strum';

const L = (text: string) => ({ kind: 'lyric' as const, text });

describe('strum patterns', () => {
  it('every built-in is valid for its meter and resolvable by id', () => {
    for (const p of PATTERNS) {
      expect(isValidStrokes(p.meter, p.strokes), p.id).toBe(true);
      expect(getPattern(p.id)).toBe(p);
      expect(p.hint.length).toBeGreaterThan(5);
    }
  });

  it('round-trips custom references and rejects bad ones', () => {
    const ref = customRef('3/4', 'D-UDU-');
    expect(getPattern(ref)).toMatchObject({ meter: '3/4', strokes: 'D-UDU-' });
    expect(getPattern('custom:4/4:DUD')).toBeNull();
    expect(getPattern('custom:5/4:DUDUDUDUDU')).toBeNull();
    expect(getPattern('custom:4/4:DUDUDUDQ')).toBeNull();
    expect(getPattern('nope')).toBeNull();
    expect(getPattern(undefined)).toBeNull();
  });

  it('labels the slots', () => {
    expect(counts('4/4')).toEqual(['1', '&', '2', '&', '3', '&', '4', '&']);
    expect(counts('3/4')).toEqual(['1', '&', '2', '&', '3', '&']);
    expect(counts('6/8')).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(counts('4/4')).toHaveLength(SLOTS['4/4']);
  });

  it('times slots from the tempo without drift', () => {
    expect(slotMs('4/4', 120)).toBe(250);
    expect(slotMs('3/4', 60)).toBe(500);
    expect(slotMs('6/8', 60)).toBeCloseTo(333.33, 1);
    expect(slotAt(0, '4/4', 120)).toBe(0);
    expect(slotAt(249, '4/4', 120)).toBe(0);
    expect(slotAt(250, '4/4', 120)).toBe(1);
    expect(slotAt(2000, '4/4', 120)).toBe(0); // wraps after a bar
    expect(slotAt(1e7 + 250, '4/4', 120)).toBe(1);
    expect(slotAt(1600, '6/8', 60)).toBe(4);
  });

  it('averages the last four taps', () => {
    expect(tapTempo([0])).toBeNull();
    expect(tapTempo([0, 500])).toBe(120);
    expect(tapTempo([0, 1000, 1500, 2000, 2500])).toBe(120); // the slow first gap is dropped
    expect(clampBpm(500)).toBe(200);
  });

  it('suggests a pattern from the chart text', () => {
    expect(suggestPattern([L('la la la')])).toBe('downs');
    expect(suggestPattern([L('Ritmo: vals')])).toBe('waltz');
    expect(suggestPattern([L('Rhythm: Balada')])).toBe('ballad');
    expect(suggestPattern([L('Strum: folk')])).toBe('folk');
    expect(suggestPattern([L('Rasgueo: pop suave')])).toBe('folk');
    expect(suggestPattern([L('Time 3/4')])).toBe('waltz');
    expect(suggestPattern([L('Compás 6/8')])).toBe('six-eight');
    expect(suggestPattern([L('ritmo: 6/8 lento')])).toBe('six-eight');
  });

  it('resolves section overrides over the song pattern over the suggestion', () => {
    const lines = [L('hello')];
    const prefs = { pattern: 'folk', bpm: 90, sections: { chorus: 'ballad', bridge: 'gone' } };
    expect(activePatternRef(prefs, lines, 'chorus')).toBe('ballad');
    expect(activePatternRef(prefs, lines, 'verse')).toBe('folk');
    expect(activePatternRef(prefs, lines, 'bridge')).toBe('folk'); // unknown override ignored
    expect(activePatternRef(undefined, [L('vals')], 'chorus')).toBe('waltz');
  });
});

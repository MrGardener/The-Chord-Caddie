import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseChord } from './theory/chord';
import { ChordSynth, chordVoicing, voicingFor } from './synth';

describe('chord voicing', () => {
  it('stacks a major triad above the root, doubling the root up', () => {
    expect(chordVoicing(parseChord('C')!)).toEqual([48, 52, 55, 60]);
    expect(chordVoicing(parseChord('G')!)).toEqual([55, 59, 62, 67]);
  });
  it('keeps every note between C3 and C5, even for high roots and sevenths', () => {
    for (const root of ['B', 'A#', 'Bmaj7', 'B7', 'Bdim7']) {
      const v = chordVoicing(parseChord(root)!);
      expect(Math.min(...v)).toBeGreaterThanOrEqual(48);
      expect(Math.max(...v)).toBeLessThanOrEqual(72);
    }
  });
  it('includes minor thirds, sevenths and a low slash bass', () => {
    expect(chordVoicing(parseChord('Am7')!)).toEqual([57, 60, 64, 67, 69]);
    expect(chordVoicing(parseChord('C/E')!)).toEqual([40, 48, 52, 55, 60]);
  });
  it('reads Do Re Mi names and ignores non-chords', () => {
    expect(voicingFor('Lam')).toEqual(voicingFor('Am'));
    expect(voicingFor('hello')).toEqual([]);
  });
});

function fakeContext() {
  const started: number[] = [];
  const stopped: number[] = [];
  const param = () => ({ value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() });
  const node = () => ({ connect: vi.fn(), gain: param(), frequency: param(), detune: param(), type: '' });
  const ctx = {
    currentTime: 1,
    state: 'running',
    destination: {},
    resume: vi.fn(),
    close: vi.fn(() => Promise.resolve()),
    createGain: () => node(),
    createBiquadFilter: () => node(),
    createOscillator: () => ({ ...node(), start: () => started.push(1), stop: () => stopped.push(1) }),
  };
  return { ctx: ctx as unknown as AudioContext, started, stopped, close: ctx.close };
}

describe('ChordSynth', () => {
  afterEach(() => vi.useRealTimers());

  it('does nothing before it is unlocked', () => {
    const f = fakeContext();
    const s = new ChordSynth(0.5, () => f.ctx);
    s.play([48, 52, 55]);
    expect(f.started).toHaveLength(0);
  });

  it('plays two oscillators per note and fades the old chord when the chord changes', () => {
    const f = fakeContext();
    const s = new ChordSynth(0.5, () => f.ctx);
    expect(s.unlock()).toBe(true);
    s.play([48, 52, 55]);
    expect(f.started).toHaveLength(6);
    expect(f.stopped).toHaveLength(0);
    s.play([50, 53, 57]);
    expect(f.stopped).toHaveLength(6);
    expect(f.started).toHaveLength(12);
  });

  it('closes the audio context on dispose', () => {
    vi.useFakeTimers();
    const f = fakeContext();
    const s = new ChordSynth(0.5, () => f.ctx);
    s.unlock();
    s.play([48, 52, 55]);
    s.dispose();
    expect(f.stopped).toHaveLength(6);
    vi.advanceTimersByTime(1000);
    expect(f.close).toHaveBeenCalled();
  });

  it('reports no audio when the browser has none', () => {
    expect(new ChordSynth(0.5, () => null).unlock()).toBe(false);
  });
});

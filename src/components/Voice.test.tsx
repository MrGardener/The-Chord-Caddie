// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const mic = vi.hoisted(() => ({
  handler: null as null | ((f: { t: number; freq: number | null; level: number }) => void),
  start: vi.fn(),
  stop: vi.fn(),
  listening: false,
}));
vi.mock('./useMic', () => ({
  useMic: (h: (f: { t: number; freq: number | null; level: number }) => void) => {
    mic.handler = h;
    return { listening: mic.listening, error: '', start: mic.start, stop: mic.stop };
  },
}));
vi.mock('./useWakeLock', () => ({ useWakeLock: () => undefined }));

import { VoiceRangeFinder } from './VoiceRange';
import { SingCheck } from './SingCheck';
import { FindMyKey } from './Voice';
import { parseChord } from '../lib/theory/chord';

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
let clock = 0;
/** Sing a note for `ms` (frames every 30 ms). */
function sing(midi: number | null, ms: number) {
  act(() => {
    for (let i = 0; i < ms / 30; i++) {
      clock += 30;
      mic.handler!({ t: clock, freq: midi === null ? null : hz(midi), level: 0.2 });
    }
  });
}

beforeEach(() => { clock = 1000; mic.listening = false; mic.start.mockClear(); mic.stop.mockClear(); });
afterEach(cleanup);

describe('VoiceRangeFinder', () => {
  it('walks through the low and high note and saves the range', () => {
    const onSave = vi.fn();
    render(<VoiceRangeFinder naming="letters" onSave={onSave} />);
    fireEvent.click(screen.getByText('Find my voice range'));
    expect(mic.start).toHaveBeenCalled();
    expect(screen.getByTestId('range-step').textContent).toMatch(/lowest comfortable/);
    sing(43, 1700); // G2
    expect(screen.getByTestId('range-step').textContent).toMatch(/highest comfortable/);
    sing(null, 1000);
    sing(62, 1700); // D4
    expect(onSave).toHaveBeenCalledWith({ low: 43, high: 62 });
    expect(mic.stop).toHaveBeenCalled();
  });

  it('does not accept a short note', () => {
    const onSave = vi.fn();
    render(<VoiceRangeFinder naming="letters" onSave={onSave} />);
    fireEvent.click(screen.getByText('Find my voice range'));
    sing(43, 900);
    expect(screen.getByTestId('range-step').textContent).toMatch(/lowest/);
  });

  it('shows the live note in the chosen naming and a plain description of a saved range', () => {
    render(<VoiceRangeFinder naming="solfege" range={{ low: 43, high: 62 }} onSave={() => undefined} />);
    expect(screen.getByTestId('range-text').textContent).toContain('about Sol2 to Re4 — like a baritone');
    fireEvent.click(screen.getByText('Redo'));
    sing(45, 300);
    expect(screen.getByTestId('range-live').textContent).toBe('La2');
  });
});

describe('SingCheck', () => {
  it('tap a chord: chord tone is green, a passing note yellow, a wrong note red', () => {
    mic.listening = true;
    render(<SingCheck naming="letters" />);
    expect(screen.getByTestId('sc-verdict').dataset.kind).toBe('pick');
    fireEvent.click(screen.getByRole('button', { name: 'C' }));
    sing(64, 400); // E
    expect(screen.getByTestId('sc-verdict').dataset.kind).toBe('chord');
    sing(null, 1200);
    sing(62, 400); // D, in C major
    expect(screen.getByTestId('sc-verdict').dataset.kind).toBe('scale');
    sing(null, 1200);
    sing(61, 400); // C#
    expect(screen.getByTestId('sc-verdict').dataset.kind).toBe('outside');
  });

  it('follows the chord at the reading line and can be stepped by hand', () => {
    mic.listening = true;
    const chords = [
      { label: 'C', chord: parseChord('C')!, line: 1 },
      { label: 'G', chord: parseChord('G')!, line: 3 },
    ];
    const key = { tonic: 0, mode: 'major' as const };
    const { rerender } = render(<SingCheck naming="letters" embedded song={{ chords, key, readLine: 1, scrolling: true }} />);
    expect(screen.getByTestId('sc-chord').textContent).toBe('C');
    rerender(<SingCheck naming="letters" embedded song={{ chords, key, readLine: 4, scrolling: true }} />);
    expect(screen.getByTestId('sc-chord').textContent).toBe('G');
    sing(62, 400); // D is a G tone
    expect(screen.getByTestId('sc-verdict').dataset.kind).toBe('chord');
    fireEvent.click(screen.getByLabelText('Previous chord'));
    expect(screen.getByTestId('sc-chord').textContent).toBe('C');
    sing(null, 1200);
    sing(62, 400); // D over C is only in the key
    expect(screen.getByTestId('sc-verdict').dataset.kind).toBe('scale');
  });

  it('offers the three ways with a song and a headphones hint for the synth', () => {
    const chords = [{ label: 'C', chord: parseChord('C')!, line: 0 }];
    render(<SingCheck naming="letters" song={{ chords, key: { tonic: 0, mode: 'major' }, readLine: 0, scrolling: false }} />);
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['I play, it listens', 'App plays the chords', 'Tap a chord']);
    fireEvent.click(screen.getByText('App plays the chords'));
    expect(screen.getByText(/Use headphones for best results/)).toBeTruthy();
  });
});

describe('FindMyKey', () => {
  it('measures the sung span and offers the move', () => {
    mic.listening = true;
    const onApply = vi.fn();
    const onMeasured = vi.fn();
    render(
      <FindMyKey naming="letters" range={{ low: 43, high: 62 }} shift={0} keyAfter={(d) => (d === 2 ? 'A' : '?')}
        hasStartChord={false} onMeasured={onMeasured} onApply={onApply} onClose={() => undefined} />,
    );
    fireEvent.click(screen.getByText('Start singing'));
    sing(48, 600);
    sing(null, 300);
    sing(53, 600);
    sing(null, 300);
    sing(65, 600); // F4 is above D4: needs to come down
    expect(screen.getByTestId('fk-span').textContent).toContain('Lowest C3');
    expect(screen.getByTestId('fk-span').textContent).toContain('Highest F4');
    fireEvent.click(screen.getByText('Stop'));
    expect(onMeasured).toHaveBeenCalledWith({ low: 48, high: 65 });
    const btn = screen.getByText(/Move the song/);
    expect(btn.textContent).toMatch(/^Move the song [+-]\d/);
    fireEvent.click(btn);
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('says so when nothing steady was heard', () => {
    mic.listening = true;
    render(<FindMyKey naming="letters" range={{ low: 43, high: 62 }} shift={0} keyAfter={() => 'C'} hasStartChord={false}
      onMeasured={() => undefined} onApply={() => undefined} onClose={() => undefined} />);
    fireEvent.click(screen.getByText('Start singing'));
    sing(null, 600);
    fireEvent.click(screen.getByText('Stop'));
    expect(screen.getByText(/did not hear enough steady singing/)).toBeTruthy();
  });

  it('shows a saved measurement again, moved by how far the song has moved since', () => {
    render(<FindMyKey naming="letters" range={{ low: 43, high: 62 }} saved={{ low: 48, high: 58, shift: 0 }} shift={0}
      keyAfter={() => 'C'} hasStartChord={false} onMeasured={() => undefined} onApply={() => undefined} onClose={() => undefined} />);
    expect(screen.getByTestId('fk-result').textContent).toContain('Last time you sang');
    expect(screen.getByTestId('fk-result').textContent).toContain('No move needed');
  });
});

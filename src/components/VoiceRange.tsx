import { useRef, useState } from 'react';
import type { ChordNaming } from '../lib/theory/chord';
import { SteadyTracker, VoiceRange as Range, describeRange, noteLabel, noteLabelBoth } from '../lib/voice';
import { useMic } from './useMic';
import { MiniKeyboard } from './MiniKeyboard';
import './voice.css';

/** How long a note must be held steady to be accepted. */
export const HOLD_MS = 1500;

type Step = 'low' | 'high';

interface Props {
  naming: ChordNaming;
  range?: Range;
  onSave: (r: Range) => void;
}

export function VoiceRangeFinder({ naming, range, onSave }: Props) {
  const [step, setStep] = useState<Step | null>(null);
  const [low, setLow] = useState<number | null>(null);
  const [live, setLive] = useState<{ midi: number; ms: number } | null>(null);
  const [message, setMessage] = useState('');
  const tracker = useRef(new SteadyTracker({ minMs: 150 }));
  const stepRef = useRef<Step | null>(null);
  const lowRef = useRef<number | null>(null);
  const pauseUntil = useRef(0);
  stepRef.current = step;
  lowRef.current = low;

  const mic = useMic((f) => {
    const s = stepRef.current;
    if (!s || f.t < pauseUntil.current) return;
    const { current } = tracker.current.push(f.t, f.freq);
    setLive(current);
    if (!current || current.ms < HOLD_MS) return;
    const midi = Math.round(current.midi);
    tracker.current.reset();
    pauseUntil.current = f.t + 900; // a moment to change note before the next one is listened for
    setLive(null);
    if (s === 'low') {
      setLow(midi);
      setStep('high');
      setMessage('');
    } else if (lowRef.current !== null && midi < lowRef.current + 4) {
      setMessage(`That is about the same as your low note. Sing higher — something that still feels easy.`);
    } else {
      onSave({ low: lowRef.current ?? midi, high: midi });
      setStep(null);
      mic.stop();
    }
  });

  const begin = () => {
    tracker.current.reset();
    setLow(null);
    setLive(null);
    setMessage('');
    setStep('low');
    void mic.start();
  };
  const cancel = () => { mic.stop(); setStep(null); setLive(null); setLow(null); };

  const progress = live ? Math.min(1, live.ms / HOLD_MS) : 0;
  const desc = range ? describeRange(range, naming) : null;
  const kbFrom = 36; // C2
  const kbTo = 83; // B5

  return (
    <section className="vr" aria-label="Voice range">
      {step === null && (
        <>
          {range && desc ? (
            <>
              <p className="vr-result" data-testid="range-text">Your comfortable range is {desc.text}.</p>
              <p className="hint">{noteLabelBoth(range.low, naming)} up to {noteLabelBoth(range.high, naming)}. Songs are easiest to sing when most of the tune sits inside this.</p>
              <MiniKeyboard from={kbFrom} to={kbTo} range={range} label="Your voice range on a keyboard" />
              <button onClick={begin}>Redo</button>
            </>
          ) : (
            <>
              <p>Find the notes you can sing without straining. It takes about 20 seconds, and your voice stays on your phone.</p>
              <button className="primary big" onClick={begin}>Find my voice range</button>
            </>
          )}
        </>
      )}

      {step !== null && (
        <div className="vr-step" aria-live="polite">
          <p className="vr-ask" data-testid="range-step">
            {step === 'low'
              ? 'Sing your lowest comfortable note… and hold it.'
              : 'Now your highest comfortable note… hold it.'}
          </p>
          <p className="hint">Sing "ahh" at an easy volume, not the very lowest or highest you can squeak out. Hold it steady for a moment.</p>
          <div className="vr-note" data-testid="range-live">{live ? noteLabel(live.midi, naming) : '—'}</div>
          <div className="vr-other">{live ? noteLabel(live.midi, naming === 'letters' ? 'solfege' : 'letters') : ' '}</div>
          <div className="vr-bar" role="progressbar" aria-label="Hold steady" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <span style={{ width: `${progress * 100}%` }} />
          </div>
          {low !== null && <p className="hint">Low note: {noteLabelBoth(low, naming)}</p>}
          {message && <p className="error">{message}</p>}
          {mic.error && <p className="error">{mic.error}</p>}
          <MiniKeyboard from={kbFrom} to={kbTo} sung={live ? live.midi : null} range={low !== null ? { low, high: low } : null} label="Keyboard" />
          <button onClick={cancel}>Cancel</button>
        </div>
      )}
      {step === null && mic.error && <p className="error">{mic.error}</p>}
    </section>
  );
}

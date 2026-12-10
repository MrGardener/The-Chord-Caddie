import { useRef, useState } from 'react';
import type { ChordNaming } from '../lib/theory/chord';
import {
  SteadyTracker, VoiceNote, VoiceRange, bestTranspose, noteLabel, noteLabelBoth, sungSpan,
} from '../lib/voice';
import { VoiceRangeFinder } from './VoiceRange';
import { SingCheck } from './SingCheck';
import { MiniKeyboard } from './MiniKeyboard';
import { useMic } from './useMic';
import './voice.css';

/** The Voice area of the Tuner tab: find your range, and check your singing against any chord. */
export function Voice({ naming, range, onRange }: { naming: ChordNaming; range?: VoiceRange; onRange: (r: VoiceRange) => void }) {
  const [view, setView] = useState<'range' | 'check'>('range');
  return (
    <section className="voice">
      <div className="seg" role="radiogroup" aria-label="Voice tools">
        <button role="radio" aria-checked={view === 'range'} className={view === 'range' ? 'on' : ''} onClick={() => setView('range')}>My voice range</button>
        <button role="radio" aria-checked={view === 'check'} className={view === 'check' ? 'on' : ''} onClick={() => setView('check')}>Sing check</button>
      </div>
      {view === 'range' ? (
        <>
          <VoiceRangeFinder naming={naming} range={range} onSave={onRange} />
          <p className="hint">Open a song and tap "Find my key" to see which key fits this range.</p>
        </>
      ) : (
        <>
          <p className="hint">Tap a chord, then sing. It tells you whether your note fits the chord, is in the key, or is outside.</p>
          <SingCheck naming={naming} />
        </>
      )}
    </section>
  );
}

const sign = (n: number) => (n > 0 ? `+${n}` : String(n));

interface FindProps {
  naming: ChordNaming;
  /** The stored voice range. */
  range: VoiceRange;
  /** Measured earlier for this song: what was sung, and how far the song was moved at the time. */
  saved?: VoiceRange & { shift: number };
  /** How far the song is moved now (-6..+6, from its original key). */
  shift: number;
  /** Name of the key the song would be in after moving it by this many semitones. */
  keyAfter: (delta: number) => string;
  /** The song uses "Start on" a chord, which a plain move replaces. */
  hasStartChord: boolean;
  onMeasured: (span: VoiceRange) => void;
  /** Move the song by this many semitones from where it is now. */
  onApply: (delta: number) => void;
  onClose: () => void;
}

/** Sing the song once (a verse and the chorus); suggests the move that fits your voice. */
export function FindMyKey({ naming, range, saved, shift, keyAfter, hasStartChord, onMeasured, onApply, onClose }: FindProps) {
  const [phase, setPhase] = useState<'idle' | 'listening' | 'result'>('idle');
  const [notes, setNotes] = useState<VoiceNote[]>([]);
  const [live, setLive] = useState<{ midi: number; ms: number } | null>(null);
  const [none, setNone] = useState(false);
  const [span, setSpan] = useState<VoiceRange | null>(null);
  const tracker = useRef(new SteadyTracker({ minMs: 150 }));
  const notesRef = useRef<VoiceNote[]>([]);

  const mic = useMic((f) => {
    const r = tracker.current.push(f.t, f.freq);
    setLive(r.current);
    if (r.finished) {
      notesRef.current = [...notesRef.current, r.finished];
      setNotes(notesRef.current);
    }
  }, 0.02);

  const begin = () => {
    tracker.current.reset();
    notesRef.current = [];
    setNotes([]);
    setLive(null);
    setNone(false);
    setPhase('listening');
    void mic.start();
  };
  const finish = () => {
    const last = tracker.current.flush();
    if (last) notesRef.current = [...notesRef.current, last];
    mic.stop();
    setLive(null);
    const s = sungSpan(notesRef.current);
    if (!s) { setNone(true); setPhase('idle'); return; }
    setSpan(s);
    onMeasured(s);
    setPhase('result');
  };

  // Shown again later: the saved span, moved by however far the song has moved since.
  const shown: VoiceRange | null = phase === 'result' ? span : saved ? { low: saved.low + (shift - saved.shift), high: saved.high + (shift - saved.shift) } : null;
  const best = shown ? bestTranspose(shown, range) : null;
  const sofar = sungSpan(live && live.ms >= 300 ? [...notes, { midi: live.midi, startMs: 0, endMs: live.ms }] : notes);

  return (
    <section className="fk" aria-label="Find my key">
      <div className="sc-head"><strong>Find my key</strong><button className="sc-close" onClick={() => { mic.stop(); onClose(); }}>Close</button></div>

      {phase === 'listening' ? (
        <>
          <p>Sing the song the way you know it: a verse and the chorus. You can press Scroll to follow the words. Tap Stop when you are done.</p>
          <div className="vr-note" data-testid="fk-live">{live ? noteLabel(live.midi, naming) : '—'}</div>
          <p className="fk-span" data-testid="fk-span">
            {sofar ? <>Lowest {noteLabelBoth(sofar.low, naming)} · Highest {noteLabelBoth(sofar.high, naming)}</> : 'Waiting for steady notes…'}
          </p>
          <button className="primary big" onClick={finish}>Stop</button>
        </>
      ) : (
        <>
          {!shown && <p>Sing a verse and the chorus. The app listens to the lowest and highest notes, then suggests the key that fits your voice.</p>}
          {none && <p className="error">I did not hear enough steady singing. Hold each note a little longer and sing a bit closer to the phone.</p>}
          {shown && best && (
            <div className="fk-result" data-testid="fk-result">
              <p>
                {phase === 'result' ? 'You sang' : 'Last time you sang'} about {noteLabel(shown.low, naming)} to {noteLabel(shown.high, naming)} in the song's key now.
                {' '}Your range is {noteLabel(range.low, naming)} to {noteLabel(range.high, naming)}.
              </p>
              {best.shift === 0 && best.fits && <p className="fk-good">That already fits your voice. No move needed.</p>}
              {best.shift !== 0 && best.fits && <p>Moving the song {sign(best.shift)} puts it inside your range.</p>}
              {!best.fits && <p>This tune is wider than your comfortable range. {best.shift === 0 ? 'Leaving it as it is' : `Moving it ${sign(best.shift)}`} is the closest fit, with {best.overflow} {best.overflow === 1 ? 'note' : 'notes'} outside.</p>}
              <MiniKeyboard from={36} to={83} range={range} sung={null} label="Your range" />
              {best.shift !== 0 && (
                <button className="primary" onClick={() => onApply(best.shift)}>Move the song {sign(best.shift)} (to {keyAfter(best.shift)})</button>
              )}
              {best.shift !== 0 && hasStartChord && <p className="hint">This replaces your "Start on" choice with a plain move of every chord.</p>}
            </div>
          )}
          {mic.error && <p className="error">{mic.error}</p>}
          <button className={shown ? '' : 'primary big'} onClick={begin}>{shown ? 'Sing it again' : 'Start singing'}</button>
        </>
      )}
    </section>
  );
}

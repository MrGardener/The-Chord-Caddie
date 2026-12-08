import { useEffect, useRef, useState } from 'react';
import { detectPitch, midiName, Reading } from '../lib/tuner/pitch';
import { PitchTracker, advise, Advice } from '../lib/tuner/stabilizer';
import { TUNINGS, TUNER_INSTRUMENTS, tuningsFor } from '../lib/tuner/tunings';
import { useWakeLock } from './useWakeLock';

export function Tuner({ tuningId, onTuning }: { tuningId: string; onTuning: (id: string) => void }) {
  const tuning = TUNINGS.find((t) => t.id === tuningId) ?? TUNINGS[0];
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const [lock, setLock] = useState<number | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [advice, setAdvice] = useState<Advice | null>(null);
  const lockRef = useRef(lock);
  lockRef.current = lock;
  const notesRef = useRef(tuning.notes);
  notesRef.current = tuning.notes;
  const tracker = useRef(new PitchTracker());
  const stopRef = useRef<() => void>(() => undefined);
  useWakeLock(true); // keep the screen on while tuning

  useEffect(() => () => stopRef.current(), []);
  // A new target means old readings no longer apply.
  useEffect(() => { tracker.current.reset(); setReading(null); setAdvice(null); }, [tuning.id, lock]);

  async function start() {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      let raf = 0;
      let inTune = false;
      const tick = () => {
        analyser.getFloatTimeDomainData(buf);
        const r = tracker.current.update(detectPitch(buf, ctx.sampleRate), notesRef.current, lockRef.current);
        setReading(r);
        if (r) {
          const a = advise(r.cents, inTune);
          inTune = a.state === 'in';
          setAdvice(a);
        } else {
          inTune = false;
          setAdvice(null);
        }
        raf = requestAnimationFrame(tick);
      };
      tick();
      stopRef.current = () => {
        cancelAnimationFrame(raf);
        stream.getTracks().forEach((t) => t.stop());
        ctx.close();
        tracker.current.reset();
        setReading(null);
        setAdvice(null);
        setListening(false);
      };
      setListening(true);
    } catch {
      setError('Microphone is not available. Allow microphone access for this site and try again.');
    }
  }

  const cents = reading ? Math.max(-50, Math.min(50, reading.cents)) : 0;
  const target = reading ? tuning.notes[reading.string] : null;
  const n = tuning.notes.length;

  return (
    <section className="tuner">
      <div className="row tuner-pick">
        <label className="field">
          Instrument
          <select aria-label="Instrument" value={tuning.instrument} onChange={(e) => onTuning(tuningsFor(e.target.value as typeof tuning.instrument)[0].id)}>
            {TUNER_INSTRUMENTS.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </label>
        <label className="field">
          Tuning
          <select aria-label="Tuning" value={tuning.id} onChange={(e) => { setLock(null); onTuning(e.target.value); }}>
            {tuningsFor(tuning.instrument).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
      </div>

      <div className={`meter ${advice?.state ?? ''}`} aria-live="polite">
        <svg viewBox="0 0 200 110" className="gauge" aria-hidden="true">
          <path d="M20 100 A80 80 0 0 1 180 100" className="arc" />
          <path d="M94.4 20.2 A80 80 0 0 1 105.6 20.2" className="zone" />
          {[-50, -25, 0, 25, 50].map((c) => {
            const a = ((c / 50) * 60 - 90) * (Math.PI / 180);
            return <line key={c} x1={100 + 70 * Math.cos(a)} y1={100 + 70 * Math.sin(a)} x2={100 + 80 * Math.cos(a)} y2={100 + 80 * Math.sin(a)} className="tick" />;
          })}
          <text x="22" y="108" className="end">♭</text>
          <text x="172" y="108" className="end">♯</text>
          <line x1="100" y1="100" x2="100" y2="28" className="needle" style={{ transform: `rotate(${(cents / 50) * 60}deg)` }} />
          <circle cx="100" cy="100" r="6" className="hub" />
        </svg>
        <div className="note">{reading ? reading.note : '—'}</div>
        <div className="detail">
          {reading
            ? `${reading.cents > 0 ? '+' : ''}${reading.cents} cents · target ${midiName(target!)}`
            : listening ? 'Play one string and let it ring' : 'Tap Start and play a string'}
        </div>
        <div className="verdict" data-testid="advice">
          {advice && <span className="arrow" aria-hidden="true">{advice.state === 'in' ? '✓' : advice.state === 'low' ? '▲' : '▼'}</span>}
          {advice?.text ?? ''}
        </div>
      </div>

      <div className="strings" role="group" aria-label="Strings (tap to lock)" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>
        {tuning.notes.map((note, i) => (
          <button
            key={i}
            className={`string-btn ${reading && tuning.notes[reading.string] === note ? 'active' : ''} ${lock === i ? 'locked' : ''}`}
            aria-pressed={lock === i}
            onClick={() => setLock(lock === i ? null : i)}
          >
            {midiName(note)}
          </button>
        ))}
      </div>
      <p className="hint">
        {lock === null
          ? 'Finds the string by itself. Tap a string to lock it.'
          : `Locked to ${midiName(tuning.notes[lock])}. Tap it again to unlock.`}
        {tuning.instrument === 'charango' && ' Pluck one string at a time, resting a finger lightly on its partner. The middle pair is an octave: one string E4, the other E5.'}
      </p>

      <button className="primary big" onClick={() => (listening ? stopRef.current() : start())}>
        {listening ? 'Stop' : 'Start tuner'}
      </button>
      {error && <p className="error">{error}</p>}
    </section>
  );
}

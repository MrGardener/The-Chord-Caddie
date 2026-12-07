import { useEffect, useRef, useState } from 'react';
import { detectPitch, readTuning, midiName, Reading } from '../lib/tuner/pitch';
import { TUNINGS } from '../lib/tuner/tunings';

export function Tuner({ tuningId, onTuning }: { tuningId: string; onTuning: (id: string) => void }) {
  const tuning = TUNINGS.find((t) => t.id === tuningId) ?? TUNINGS[0];
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const [lock, setLock] = useState<number | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const lockRef = useRef(lock);
  lockRef.current = lock;
  const notesRef = useRef(tuning.notes);
  notesRef.current = tuning.notes;
  const stopRef = useRef<() => void>(() => undefined);

  useEffect(() => () => stopRef.current(), []);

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
      const recent: number[] = [];
      let raf = 0;
      let quietFrames = 0;
      const tick = () => {
        analyser.getFloatTimeDomainData(buf);
        const f = detectPitch(buf, ctx.sampleRate);
        if (f) {
          quietFrames = 0;
          recent.push(f);
          if (recent.length > 5) recent.shift();
          const median = [...recent].sort((a, b) => a - b)[Math.floor(recent.length / 2)];
          setReading(readTuning(median, notesRef.current, lockRef.current));
        } else if (++quietFrames > 45) {
          recent.length = 0;
          setReading(null);
        }
        raf = requestAnimationFrame(tick);
      };
      tick();
      stopRef.current = () => {
        cancelAnimationFrame(raf);
        stream.getTracks().forEach((t) => t.stop());
        ctx.close();
        setListening(false);
      };
      setListening(true);
    } catch {
      setError('Microphone is not available. Allow microphone access for this site and try again.');
    }
  }

  const cents = reading ? Math.max(-50, Math.min(50, reading.cents)) : 0;
  const inTune = reading && Math.abs(reading.cents) <= 5;
  const target = reading ? tuning.notes[reading.string] : null;

  return (
    <section className="tuner">
      <label className="field">
        Tuning
        <select value={tuning.id} onChange={(e) => onTuning(e.target.value)}>
          {TUNINGS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>

      <div className={`meter ${inTune ? 'in-tune' : ''}`} aria-live="polite">
        <svg viewBox="0 0 200 110" className="gauge" aria-hidden="true">
          <path d="M20 100 A80 80 0 0 1 180 100" className="arc" />
          {[-50, -25, 0, 25, 50].map((c) => {
            const a = ((c / 50) * 60 - 90) * (Math.PI / 180);
            return <line key={c} x1={100 + 70 * Math.cos(a)} y1={100 + 70 * Math.sin(a)} x2={100 + 80 * Math.cos(a)} y2={100 + 80 * Math.sin(a)} className="tick" />;
          })}
          <line x1="100" y1="100" x2="100" y2="28" className="needle" style={{ transform: `rotate(${(cents / 50) * 60}deg)` }} />
          <circle cx="100" cy="100" r="6" className="hub" />
        </svg>
        <div className="note">{reading ? reading.note : '—'}</div>
        <div className="detail">
          {reading
            ? `${reading.freq.toFixed(1)} Hz · ${reading.cents > 0 ? '+' : ''}${reading.cents} cents · target ${midiName(target!)}`
            : listening ? 'Play one string' : 'Tap Start and play a string'}
        </div>
        <div className="verdict">
          {reading ? (inTune ? 'In tune' : reading.cents < 0 ? 'Too low: tighten' : 'Too high: loosen') : ''}
        </div>
      </div>

      <div className="strings" role="group" aria-label="Strings (tap to lock)">
        {tuning.notes.map((n, i) => (
          <button
            key={i}
            className={`string-btn ${reading?.string === i ? 'active' : ''} ${lock === i ? 'locked' : ''}`}
            aria-pressed={lock === i}
            onClick={() => setLock(lock === i ? null : i)}
          >
            {midiName(n)}
          </button>
        ))}
      </div>
      <p className="hint">{lock === null ? 'Auto string detection. Tap a string to lock it.' : `Locked to string ${6 - lock} (${midiName(tuning.notes[lock])}). Tap again to unlock.`}</p>

      <button className="primary big" onClick={() => (listening ? stopRef.current() : start())}>
        {listening ? 'Stop' : 'Start tuner'}
      </button>
      {error && <p className="error">{error}</p>}
    </section>
  );
}

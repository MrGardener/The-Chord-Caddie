import { useEffect, useMemo, useRef, useState } from 'react';
import { detectPitch, midiName, noteParts, pitchClassName, Reading, NoteNaming } from '../lib/tuner/pitch';
import { PitchTracker, advise, advisePiano, adviseQuena, adviseAny, isLowPianoKey, Advice } from '../lib/tuner/stabilizer';
import { TUNINGS, TUNER_INSTRUMENTS, DETECT_RANGE, ANY_NOTES, tuningsFor } from '../lib/tuner/tunings';
import { QUENA_KEYS, detectQuenaKey, describeFingering, quenaKeyPc, quenaLowestMidi, quenaNotes, QuenaNote } from '../lib/tuner/quena';
import { useWakeLock } from './useWakeLock';
import './tuner.css';

const fullName = (midi: number, naming: NoteNaming) => `${pitchClassName(midi, naming)}${noteParts(midi).octave}`;
const otherNaming = (n: NoteNaming): NoteNaming => (n === 'solfege' ? 'letters' : 'solfege');

interface Props {
  tuningId: string;
  onTuning: (id: string) => void;
  /** How note names are shown (letters or Do Re Mi), matching the chord setting. */
  naming?: NoteNaming;
  /** The quena's key as a note name such as "G", kept in settings. */
  quenaKey?: string;
  onQuenaKey?: (key: string) => void;
}

export function Tuner({ tuningId, onTuning, naming = 'letters', quenaKey, onQuenaKey }: Props) {
  const tuning = TUNINGS.find((t) => t.id === tuningId) ?? TUNINGS[0];
  const kind = tuning.instrument;
  const wide = kind === 'piano' || kind === 'quena' || kind === 'any';
  const [a4, setA4] = useState(440);
  const [localKey, setLocalKey] = useState('G');
  const keyName = quenaKey ?? localKey;
  const setKey = (k: string) => { setLocalKey(k); onQuenaKey?.(k); };
  const [finding, setFinding] = useState(false);
  const [found, setFound] = useState<string | null>(null);
  const [history, setHistory] = useState<number[]>([]);
  const quenaList = quenaNotes(quenaKeyPc(keyName));
  // Wide instruments are tracked note by note over a chromatic range; the strings view uses the tuning.
  const trackNotes = kind === 'quena'
    ? Array.from({ length: 40 }, (_, i) => quenaLowestMidi(quenaKeyPc(keyName)) - 5 + i)
    : tuning.notes;
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const [lock, setLock] = useState<number | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [advice, setAdvice] = useState<Advice | null>(null);
  const lockRef = useRef(lock);
  lockRef.current = lock;
  const notesRef = useRef(trackNotes);
  notesRef.current = finding ? ANY_NOTES : trackNotes;
  const a4Ref = useRef(a4);
  a4Ref.current = a4;
  const kindRef = useRef<string>(kind);
  kindRef.current = finding ? 'find' : kind;
  const findRef = useRef({ pc: -1, count: 0 });
  const tracker = useRef(new PitchTracker());
  const stopRef = useRef<() => void>(() => undefined);
  useWakeLock(true); // keep the screen on while tuning

  useEffect(() => () => stopRef.current(), []);
  // A new target means old readings no longer apply.
  useEffect(() => {
    tracker.current = wide ? new PitchTracker({ confirmFrames: 3, silenceFrames: 14 }) : new PitchTracker();
    setReading(null); setAdvice(null); setHistory([]); findRef.current = { pc: -1, count: 0 };
  }, [tuning.id, lock, wide, finding, keyName]);
  // Wide ranges need a longer buffer, so restart the microphone when switching between the two kinds.
  const wasWide = useRef(wide);
  useEffect(() => {
    if (wasWide.current !== wide) stopRef.current();
    wasWide.current = wide;
    if (!wide) setFinding(false);
  }, [wide]);

  async function start() {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = wide ? 8192 : 4096;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      let raf = 0;
      let inTune = false;
      let last = 0;
      const tick = (now = 0) => {
        raf = requestAnimationFrame(tick);
        // Long buffers are slow to analyse, so look about 14 times a second.
        if (wide && now - last < 70) return;
        last = now;
        analyser.getFloatTimeDomainData(buf);
        const k = kindRef.current;
        const range = DETECT_RANGE[k === 'find' ? 'quena' : (k as keyof typeof DETECT_RANGE)];
        const ref = a4Ref.current;
        const hz = k === 'find' ? detectPitch(buf, ctx.sampleRate, 150, 1100) : detectPitch(buf, ctx.sampleRate, range.minHz, range.maxHz);
        const r = tracker.current.update(hz === null ? null : (hz * 440) / ref, notesRef.current, lockRef.current);
        setReading(r);
        if (k === 'find') {
          const f = r ? detectQuenaKey(r.freq) : null;
          const c = findRef.current;
          if (f && Math.abs(r!.cents) <= 40) {
            c.count = c.pc === f.pc ? c.count + 1 : 1;
            c.pc = f.pc;
            if (c.count === 12) { setKey(f.name); setFound(f.name); setFinding(false); }
          } else { c.count = 0; c.pc = -1; }
        }
        if (r) {
          const adv = k === 'piano' ? advisePiano : k === 'quena' ? adviseQuena : k === 'any' || k === 'find' ? adviseAny : advise;
          const a = adv(r.cents, inTune);
          inTune = a.state === 'in';
          setAdvice(a);
          if (k === 'any') {
            const m = notesRef.current[r.string];
            setHistory((h) => (h[0] === m ? h : [m, ...h].slice(0, 8)));
          }
        } else {
          inTune = false;
          setAdvice(null);
        }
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
  const heardMidi = reading && wide ? notesRef.current[reading.string] : null;
  const quenaHit: QuenaNote | undefined = heardMidi !== null ? quenaList.find((q) => q.midi === heardMidi) : undefined;
  const bigName = heardMidi !== null ? pitchClassName(heardMidi, naming) : reading ? reading.note : '—';
  const hint = !listening
    ? kind === 'piano' ? 'Tap Start, then play one key and let it ring'
      : kind === 'quena' ? (finding ? 'Tap Start, then play your lowest note' : 'Tap Start and play a note')
      : kind === 'any' ? 'Tap Start and play or sing any note'
      : 'Tap Start and play a string'
    : kind === 'piano' ? 'Play one key and let it ring'
      : finding ? 'Cover all six front holes and the thumb hole, then blow a steady note'
      : kind === 'quena' ? 'Play a note and hold it steady'
      : kind === 'any' ? 'Play or sing a note'
      : 'Play one string and let it ring';

  return (
    <section className="tuner">
      <div className="row tuner-pick">
        <label className="field">
          Instrument
          <select aria-label="Instrument" value={kind} onChange={(e) => onTuning(tuningsFor(e.target.value as typeof kind)[0].id)}>
            {TUNER_INSTRUMENTS.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </label>
        {!wide && (
          <label className="field">
            Tuning
            <select aria-label="Tuning" value={tuning.id} onChange={(e) => { setLock(null); onTuning(e.target.value); }}>
              {tuningsFor(kind).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
        )}
        {kind === 'quena' && (
          <label className="field">
            Quena key
            <select aria-label="Quena key" value={keyName} onChange={(e) => { setKey(e.target.value); setFound(null); }}>
              {QUENA_KEYS.map((k) => <option key={k.name} value={k.name}>{pitchClassName(quenaLowestMidi(k.pc), naming)}</option>)}
            </select>
          </label>
        )}
        {(kind === 'piano' || kind === 'any') && (
          <label className="field a4">
            A4 pitch (Hz)
            <input aria-label="A4 pitch" type="number" inputMode="numeric" min={415} max={466} value={a4}
              onChange={(e) => { const v = Number(e.target.value); if (v >= 415 && v <= 466) setA4(v); else if (e.target.value === '') setA4(440); }} />
          </label>
        )}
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
        <div className="note" data-testid="note">
          {wide ? bigName : reading ? reading.note : '—'}
          {heardMidi !== null && <sub className="octave">{noteParts(heardMidi).octave}</sub>}
        </div>
        {heardMidi !== null && (
          <div className="alt-name" data-testid="alt-name">
            {fullName(heardMidi, otherNaming(naming))} · {Math.round(((reading!.freq * a4) / 440) * 10) / 10} Hz
          </div>
        )}
        <div className="detail">
          {reading
            ? wide
              ? `${reading.cents > 0 ? '+' : ''}${reading.cents} cents from ${fullName(heardMidi!, naming)}`
              : `${reading.cents > 0 ? '+' : ''}${reading.cents} cents · target ${midiName(target!)}`
            : hint}
        </div>
        <div className="verdict" data-testid="advice">
          {advice && <span className="arrow" aria-hidden="true">{advice.state === 'in' ? '✓' : advice.state === 'low' ? '▲' : '▼'}</span>}
          {advice?.text ?? ''}
        </div>
        {kind === 'piano' && heardMidi !== null && isLowPianoKey(heardMidi) && (
          <p className="warn">Low keys can read an octave off. Check the key name before you turn the lever.</p>
        )}
        {kind === 'quena' && !finding && reading && !quenaHit && (
          <p className="warn">That note is not in the {pitchClassName(quenaLowestMidi(quenaKeyPc(keyName)), naming)} scale.</p>
        )}
      </div>

      {kind === 'piano' && <PianoStrip active={heardMidi} naming={naming} />}

      {kind === 'any' && (
        <div className="history" aria-label="Last notes">
          <span className="history-title">Last notes</span>
          {history.length === 0 ? <span className="muted">None yet</span> : history.map((m, i) => (
            <span key={`${i}-${m}`} className="chip">{fullName(m, naming)}</span>
          ))}
        </div>
      )}

      {kind === 'quena' && (
        <QuenaPanel
          notes={quenaList}
          keyName={keyName}
          naming={naming}
          active={quenaHit?.index ?? null}
          finding={finding}
          found={found}
          onFind={() => { setFound(null); setFinding(true); }}
          onCancel={() => setFinding(false)}
        />
      )}

      {!wide && (
        <>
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
        </>
      )}
      {kind === 'any' && <p className="hint">Shows the nearest note and how many cents sharp or flat you are. Works best with one clear note at a time.</p>}

      <button className="primary big" onClick={() => (listening ? stopRef.current() : start())}>
        {listening ? 'Stop' : 'Start tuner'}
      </button>
      {error && <p className="error">{error}</p>}
    </section>
  );
}

const WHITE = [0, 2, 4, 5, 7, 9, 11];
const KEY_W = 22;

/** All 88 keys in a strip you can scroll sideways; the detected key is highlighted. */
function PianoStrip({ active, naming }: { active: number | null; naming: NoteNaming }) {
  const ref = useRef<HTMLDivElement>(null);
  const keys = useMemo(() => {
    let w = 0;
    return Array.from({ length: 88 }, (_, i) => {
      const midi = 21 + i;
      const black = !WHITE.includes(midi % 12);
      const x = black ? w * KEY_W - 7 : w * KEY_W;
      if (!black) w++;
      return { midi, black, x };
    });
  }, []);
  useEffect(() => {
    const el = ref.current;
    const k = keys.find((x) => x.midi === active);
    if (el && k) el.scrollLeft = Math.max(0, k.x - el.clientWidth / 2);
  }, [active, keys]);
  return (
    <div className="piano" ref={ref} role="img" aria-label={active === null ? 'Piano keys' : `Piano key ${fullName(active, naming)}`}>
      <div className="piano-keys" style={{ width: 52 * KEY_W }}>
        {keys.map((k) => (
          <div
            key={k.midi}
            data-midi={k.midi}
            className={`pkey ${k.black ? 'black' : 'white'} ${k.midi === active ? 'on' : ''}`}
            style={{ left: k.x }}
          >
            {!k.black && k.midi % 12 === 0 && <span>{pitchClassName(k.midi, naming)}{noteParts(k.midi).octave}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Fingering({ note }: { note: QuenaNote }) {
  const r = 7;
  const circle = (state: string, cx: number, cy: number, key: string) => (
    <g key={key}>
      <circle cx={cx} cy={cy} r={r} className={`hole ${state}`} />
      {state === 'half' && <path d={`M${cx - r} ${cy} A${r} ${r} 0 0 0 ${cx + r} ${cy} Z`} className="hole-fill" />}
    </g>
  );
  return (
    <svg viewBox="0 0 48 112" className="fingering" role="img" aria-label={describeFingering(note)}>
      {circle(note.thumb, 9, 12, 't')}
      <text x="9" y="30" className="hole-label">back</text>
      {note.holes.map((h, i) => circle(h, 33, 12 + i * 16, `h${i}`))}
    </svg>
  );
}

function QuenaPanel(props: {
  notes: QuenaNote[]; keyName: string; naming: NoteNaming; active: number | null;
  finding: boolean; found: string | null; onFind: () => void; onCancel: () => void;
}) {
  const { notes, keyName, naming, active, finding, found } = props;
  const [picked, setPicked] = useState<number | null>(null);
  const shown = active ?? picked;
  const lowName = pitchClassName(notes[0].midi, naming);
  return (
    <div className="quena">
      <div className="quena-find">
        {finding ? (
          <>
            <p><strong>Cover all six front holes and the thumb hole at the back.</strong> Blow a steady, gentle note. Hold it for a moment and the app will pick your key.</p>
            <button onClick={props.onCancel}>Cancel</button>
          </>
        ) : (
          <>
            <p data-testid="quena-key">Your quena is in <strong>{lowName}</strong>{found ? ' (found and saved)' : ''}. Not sure? <span className="muted">The lowest note, with every hole covered, names the key.</span></p>
            <button onClick={props.onFind}>Find my quena's key</button>
          </>
        )}
      </div>
      {shown !== null && (
        <p className="fingering-caption" data-testid="quena-fingering">
          <strong>{fullName(notes[shown].midi, naming)}</strong>: {describeFingering(notes[shown])}
        </p>
      )}
      <div className="quena-notes" role="group" aria-label={`Notes of the quena in ${keyName}`}>
        {notes.map((q) => (
          <button
            key={q.index}
            className={`quena-note ${q.index === active ? 'active' : ''} ${q.index === picked ? 'picked' : ''} ${q.overblown ? 'over' : ''}`}
            aria-pressed={q.index === picked}
            onClick={() => setPicked(picked === q.index ? null : q.index)}
          >
            <span className="qname">{pitchClassName(q.midi, naming)}<sub>{noteParts(q.midi).octave}</sub></span>
            <Fingering note={q} />
          </button>
        ))}
      </div>
      <p className="hint">
        Filled circles are covered holes, the left circle is the thumb hole at the back. Half-filled means half open. Notes marked
        "blow harder" are the second octave. Fingerings vary a little between makers.
      </p>
    </div>
  );
}

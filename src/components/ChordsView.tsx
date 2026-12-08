import { useMemo, useState } from 'react';
import { INSTRUMENTS, instrumentById } from '../instruments';
import { describeShape } from '../instruments/fingers';
import { shapeOptions, oneFingerChords, ShapeKind } from '../instruments/options';
import { ChordDiagram } from './ChordDiagram';
import { parseChord, noteName } from '../lib/theory/chord';

const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const TYPES: [string, string][] = [
  ['', 'Major'], ['m', 'Minor'], ['7', '7'], ['m7', 'm7'], ['maj7', 'maj7'],
  ['sus2', 'sus2'], ['sus4', 'sus4'], ['6', '6'], ['dim', 'dim'], ['aug', 'aug'],
];
const BEGINNER = ['C', 'G', 'D', 'A', 'E', 'Am', 'Em', 'Dm', 'F', 'G7'];

interface Props {
  instrumentId: string;
  onInstrument: (id: string) => void;
  /** Chord to show first, e.g. tapped in a song. */
  focus?: string;
}

/** Split a chord name into the picker's root and type (anything else is shown as-is). */
function pickerParts(name: string): { root: string; type: string | null } {
  const c = parseChord(name);
  if (!c) return { root: 'C', type: '' };
  const root = ROOTS.find((r) => parseChord(r)!.root === c.root) ?? noteName(c.root, false);
  const type = name.replace(/^[A-G][#b]?/, '');
  return { root, type: c.bass === undefined && TYPES.some(([t]) => t === type) ? type : null };
}

export function ChordsView({ instrumentId, onInstrument, focus }: Props) {
  const instrument = instrumentById(instrumentId);
  const [name, setNameState] = useState(focus ?? 'C');
  const [pick, setPick] = useState(0);
  const parts = pickerParts(name);
  const options = useMemo(() => shapeOptions(instrument, name), [instrument, name]);
  const chosen = options[Math.min(pick, options.length - 1)];
  const shape = chosen?.fingering ?? null;
  const oneFinger = useMemo(() => oneFingerChords(instrument), [instrument]);
  const example = useMemo(() => {
    const moved = shapeOptions(instrument, 'A').find((o) => o.title.startsWith('G shape'));
    return moved ? { from: instrument.voicing('G'), to: moved.fingering } : null;
  }, [instrument]);

  const setName = (n: string, kind?: ShapeKind) => {
    setNameState(n);
    setPick(kind ? Math.max(0, shapeOptions(instrument, n).findIndex((o) => o.kind === kind)) : 0);
  };
  const toTop = () => document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' });

  return (
    <section className="chords-view">
      <div className="row">
        <h2>Chords</h2>
        <select aria-label="Instrument" value={instrument.id} onChange={(e) => onInstrument(e.target.value)}>
          {INSTRUMENTS.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </select>
      </div>


      <div className="picker" role="group" aria-label="Root">
        {ROOTS.map((r) => (
          <button key={r} className={parts.root === r ? 'on' : ''} onClick={() => setName(r + (parts.type ?? ''))}>{r}</button>
        ))}
      </div>
      <div className="picker" role="group" aria-label="Type">
        {TYPES.map(([t, label]) => (
          <button key={t || 'maj'} className={parts.type === t ? 'on' : ''} onClick={() => setName(parts.root + t)}>{label}</button>
        ))}
      </div>

      <div className="chord-card">
        <ChordDiagram name={name} instrument={instrument} fingering={shape} large />
        <div>
          <h3>How to play {name} on the {instrument.name.toLowerCase()}</h3>
          {chosen && options.length > 1 && <p className="way-note"><strong>{chosen.title}:</strong> {chosen.note}</p>}
          {shape ? (
            <ol className="steps">
              {describeShape(instrument, shape).map((s) => <li key={s}>{s}</li>)}
            </ol>
          ) : (
            <p className="hint">No comfortable shape found for this chord on the {instrument.name.toLowerCase()}.</p>
          )}
          <p className="hint">Press with your fingertips, arched so they don't touch the other strings. Play each string one by one to check it rings clearly, then strum.</p>
        </div>
      </div>

      {options.length > 1 && (
        <div className="ways">
          <h3>Other ways to play {name}</h3>
          <div className="diagrams ways-list" role="group" aria-label={`Ways to play ${name}`}>
            {options.map((o, i) => (
              <button key={o.title} className={`way ${i === pick ? 'on' : ''}`} aria-pressed={i === pick} onClick={() => setPick(i)}>
                <ChordDiagram name={name} instrument={instrument} fingering={o.fingering} />
                <span>{o.title}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <details className="how-to-read" open={!focus}>
        <summary>How to read a chord diagram</summary>
        <div className="legend">
          <ChordDiagram name={instrument.id === 'guitar' ? 'C' : 'G'} instrument={instrument} />
          <ul>
            <li>You're looking at the neck <strong>standing up</strong>, facing you. Each <strong>vertical line</strong> is a string{instrument.doubled ? <> (on the charango, <strong>each double line is a pair of strings</strong>: always press both)</> : ''}. Their names are at the bottom.</li>
            <li>The <strong>horizontal lines</strong> are the frets. The thick bar at the top is the end of the neck (the nut). A number on the left means the shape starts at that fret.</li>
            <li><span className="key dot">1</span> <strong>Filled circle:</strong> press here, just behind the fret wire. The number is the finger: <strong>1</strong> index, <strong>2</strong> middle, <strong>3</strong> ring, <strong>4</strong> pinky.</li>
            <li><span className="key open" /> <strong>Empty circle</strong> above a string: play it <strong>open</strong>, without pressing.</li>
            <li><span className="key mute">×</span> <strong>Cross</strong> above a string: <strong>don't play</strong> it (skip it or touch it lightly to mute it).</li>
            <li><span className="key bar">1</span> <strong>Long bar:</strong> a <strong>barre</strong>. Lay your index finger flat across all those strings.</li>
          </ul>
        </div>
      </details>

      <details className="how-to-read moving">
        <summary>Moving a shape up the neck</summary>
        <ul>
          <li>Each fret is a half step. Slide a whole shape <strong>1 fret</strong> toward the body and you get the next chord up: G → G# → <strong>A</strong>. Two frets up = two half steps, so the <strong>G shape 2 frets up is an A</strong>.</li>
          <li>Open strings can't slide with your hand, so your <strong>index finger lies across the neck</strong> where the open strings were (a barre), and your other fingers make the shape one number higher (1 → 2, 2 → 3, 3 → 4).</li>
          <li>Shapes with no open strings simply slide as they are.</li>
          <li>Every chord shows these under <strong>Other ways to play</strong>: the same chord higher on the neck, with the shape it comes from.</li>
        </ul>
        {example?.from && (
          <div className="diagrams">
            <ChordDiagram name="G" instrument={instrument} fingering={example.from} />
            <span className="arrow" aria-hidden="true">→ 2 frets up →</span>
            <ChordDiagram name="A" instrument={instrument} fingering={example.to} onOpen={() => { setName('A', 'moved'); toTop(); }} />
          </div>
        )}
      </details>

      <h3>Start with these</h3>
      <div className="diagrams beginner">
        {BEGINNER.map((c) => <ChordDiagram key={c} name={c} instrument={instrument} onOpen={() => { setName(c); toTop(); }} />)}
      </div>

      <h3>One-finger chords</h3>
      <p className="hint">Chords you can play with a single finger: one fingertip, or your index finger lying flat across several strings like a little bridge.</p>
      <div className="diagrams beginner one-finger">
        {oneFinger.map((c) => <ChordDiagram key={c.name} name={c.name} instrument={instrument} fingering={c.f} onOpen={() => { setName(c.name, 'one-finger'); toTop(); }} />)}
      </div>
    </section>
  );
}

import { useState } from 'react';
import { INSTRUMENTS, instrumentById } from '../instruments';
import { describeShape } from '../instruments/fingers';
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
  const [name, setName] = useState(focus ?? 'C');
  const parts = pickerParts(name);
  const shape = instrument.voicing(name);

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
        <ChordDiagram name={name} instrument={instrument} large />
        <div>
          <h3>How to play {name} on the {instrument.name.toLowerCase()}</h3>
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

      <h3>Start with these</h3>
      <div className="diagrams beginner">
        {BEGINNER.map((c) => <ChordDiagram key={c} name={c} instrument={instrument} onOpen={() => { setName(c); document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' }); }} />)}
      </div>
    </section>
  );
}

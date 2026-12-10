import { useEffect, useMemo, useRef, useState } from 'react';
import { Chord, ChordNaming, chordNameAs, noteName, parseChord } from '../lib/theory/chord';
import { Key, keyName } from '../lib/theory/key';
import { chordNotes, classifyNote, Fit, noteLabelBoth, SteadyTracker } from '../lib/voice';
import { ChordSynth, chordVoicing } from '../lib/synth';
import { useMic } from './useMic';
import { MiniKeyboard } from './MiniKeyboard';
import './voice.css';

/** A chord of the song as played now: its name as shown and the parsed chord. */
export interface SongChord { label: string; chord: Chord; line: number }

export interface SingSong {
  chords: SongChord[];
  key: Key;
  /** Line at the reading position, and whether the song is scrolling. */
  readLine: number;
  scrolling: boolean;
}

type Mode = 'listen' | 'app' | 'tap';

const COMMON = ['C', 'G', 'D', 'A', 'E', 'Am', 'Em', 'Dm', 'F', 'Bm'];

const VERDICT: Record<Fit | 'idle' | 'pick', { text: string; short: string }> = {
  chord: { text: 'Fits the chord', short: '✓' },
  scale: { text: 'In the key — a passing note', short: '~' },
  outside: { text: 'Outside — try a different note', short: '✕' },
  idle: { text: 'Sing a note…', short: '' },
  pick: { text: 'Pick a chord first', short: '' },
};

interface Props {
  naming: ChordNaming;
  /** The song being played. Without one, only the "Tap a chord" way is offered. */
  song?: SingSong;
  /** Inside the song view: in landscape only a small colored dot is shown. */
  embedded?: boolean;
  onClose?: () => void;
}

export function SingCheck({ naming, song, embedded, onClose }: Props) {
  const hasSong = !!song && song.chords.length > 0;
  const [mode, setMode] = useState<Mode>(hasSong ? 'listen' : 'tap');
  const [override, setOverride] = useState<number | null>(null);
  const [tapped, setTapped] = useState<string | null>(null);
  const [padOn, setPadOn] = useState(false);
  const [tapKey, setTapKey] = useState<Key>({ tonic: 0, mode: 'major' });
  const [heard, setHeard] = useState<number | null>(null);
  const tracker = useRef(new SteadyTracker({ minMs: 120 }));
  const lastHeard = useRef(0);
  const synth = useRef<ChordSynth | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const chords = song?.chords ?? [];
  const readLine = song?.readLine ?? 0;
  const autoIdx = useMemo(() => {
    const at = chords.findIndex((c) => c.line === readLine);
    if (at >= 0) return at;
    let last = 0;
    chords.forEach((c, i) => { if (c.line < readLine) last = i; });
    return last;
  }, [chords, readLine]);
  useEffect(() => setOverride(null), [readLine]);
  const idx = override ?? autoIdx;
  const step = (d: -1 | 1) => setOverride(Math.max(0, Math.min(chords.length - 1, idx + d)));

  // The chords the singing is checked against.
  const grid: SongChord[] = useMemo(() => {
    if (hasSong) {
      const seen = new Set<string>();
      return chords.filter((c) => !seen.has(c.label) && !!seen.add(c.label));
    }
    return COMMON.map((n) => ({ label: chordNameAs(n, naming), chord: parseChord(n)!, line: 0 }));
  }, [hasSong, chords, naming]);
  const tappedChord = grid.find((c) => c.label === tapped) ?? null;
  const active: SongChord[] = useMemo(() => {
    if (mode === 'tap' || !hasSong) return tappedChord ? [tappedChord] : [];
    if (override !== null || mode === 'app') return chords[idx] ? [chords[idx]] : [];
    const onLine = chords.filter((c) => c.line === readLine);
    return onLine.length ? onLine : chords[idx] ? [chords[idx]] : [];
  }, [mode, hasSong, tappedChord, override, chords, idx, readLine]);
  const key = hasSong ? song!.key : tapKey;

  // What the pad plays: one chord.
  const padChord: SongChord | null = mode === 'tap' ? (padOn ? tappedChord : null) : mode === 'app' ? active[0] ?? null : null;

  const mic = useMic((f) => {
    const { current } = tracker.current.push(f.t, f.freq);
    if (current) { lastHeard.current = f.t; setHeard(current.midi); }
    else if (f.t - lastHeard.current > 900) setHeard(null);
  }, mode === 'app' || padOn ? 0.04 : 0.02);

  const ensureSynth = () => {
    if (!synth.current) synth.current = new ChordSynth(0.5);
    return synth.current.unlock();
  };
  useEffect(() => {
    const s = synth.current;
    if (!s) return;
    if (mic.listening && padChord) s.play(chordVoicing(padChord.chord));
    else s.release();
  }, [mic.listening, padChord?.label, padChord?.chord.root]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { synth.current?.dispose(); synth.current = null; }, []);

  const start = () => {
    tracker.current.reset();
    setHeard(null);
    ensureSynth();
    void mic.start();
  };
  const stop = () => { mic.stop(); setHeard(null); };
  const pickMode = (m: Mode) => {
    setMode(m);
    tracker.current.reset();
    setHeard(null);
    if (m === 'app') ensureSynth();
  };

  const result = heard !== null && active.length ? classifyNote(heard, active.map((c) => c.chord), key) : null;
  const kind: Fit | 'idle' | 'pick' = !active.length ? 'pick' : result ? result.fit : 'idle';
  const tones = active.flatMap((c) => chordNotes(c.chord));
  const chordText = active.map((c) => c.label).join(' · ');

  const nameOf = (pc: number) => chordNameAs(noteName(pc, false), naming);

  return (
    <section className={`sc ${embedded ? 'embedded' : ''} ${mic.listening ? 'on' : ''}`} aria-label="Sing check">
      <span className={`sc-dot ${mic.listening ? kind : 'idle'}`} data-testid="sc-dot" aria-hidden="true" />
      <div className="sc-body">
        <div className="sc-head">
          <strong>Sing check</strong>
          {onClose && <button className="sc-close" onClick={() => { stop(); onClose(); }}>Close</button>}
        </div>

        {hasSong && (
          <div className="seg" role="radiogroup" aria-label="How to check">
            <button role="radio" aria-checked={mode === 'listen'} className={mode === 'listen' ? 'on' : ''} onClick={() => pickMode('listen')}>I play, it listens</button>
            <button role="radio" aria-checked={mode === 'app'} className={mode === 'app' ? 'on' : ''} onClick={() => pickMode('app')}>App plays the chords</button>
            <button role="radio" aria-checked={mode === 'tap'} className={mode === 'tap' ? 'on' : ''} onClick={() => pickMode('tap')}>Tap a chord</button>
          </div>
        )}

        {mode === 'tap' && (
          <>
            <div className="sc-grid" role="group" aria-label="Chords">
              {grid.map((c) => (
                <button key={c.label} aria-pressed={tapped === c.label} className={tapped === c.label ? 'on' : ''} onClick={() => setTapped(c.label)}>{c.label}</button>
              ))}
            </div>
            {!hasSong && (
              <label className="field sc-key">
                Song key
                <select aria-label="Song key" value={`${tapKey.tonic}${tapKey.mode}`} onChange={(e) => {
                  const m = /^(\d+)(major|minor)$/.exec(e.target.value)!;
                  setTapKey({ tonic: Number(m[1]), mode: m[2] as Key['mode'] });
                }}>
                  {Array.from({ length: 12 }, (_, pc) => (['major', 'minor'] as const).map((md) => (
                    <option key={`${pc}${md}`} value={`${pc}${md}`}>{chordNameAs(keyName({ tonic: pc, mode: md }), naming)}</option>
                  )))}
                </select>
              </label>
            )}
            <label className="sc-pad">
              <input type="checkbox" checked={padOn} onChange={(e) => { setPadOn(e.target.checked); if (e.target.checked) ensureSynth(); }} />
              Play the chord softly (use headphones)
            </label>
          </>
        )}

        {mode !== 'tap' && (
          <div className="sc-chord" aria-live="polite">
            <button aria-label="Previous chord" disabled={idx <= 0} onClick={() => step(-1)}>◀</button>
            <span className="sc-chord-name" data-testid="sc-chord">{chordText || '—'}</span>
            <button aria-label="Next chord" disabled={idx >= chords.length - 1} onClick={() => step(1)}>▶</button>
          </div>
        )}
        {mode === 'listen' && <p className="hint">Play and sing. It follows the chord at the reading line{song?.scrolling ? '' : ' (use ◀ ▶ to pick one if the song is not scrolling)'}.</p>}
        {mode === 'app' && <p className="hint">Use headphones for best results, so the app's chords are not mistaken for your voice.</p>}

        <div className={`sc-verdict ${kind}`} data-testid="sc-verdict" data-kind={kind} role="status" aria-live="polite">
          <span className="sc-mark" aria-hidden="true">{VERDICT[kind].short}</span>
          <span className="sc-text">{VERDICT[kind].text}</span>
          <span className="sc-note" data-testid="sc-note">{heard !== null ? noteLabelBoth(heard, naming) : '—'}</span>
        </div>

        <MiniKeyboard from={48} to={83} tones={tones} tonic={key.tonic} sung={heard} label="Chord notes on a keyboard" />
        <p className="hint sc-legend">Colored keys are the chord's notes{active.length ? `: ${[...new Set(tones)].map(nameOf).join(' ')}` : ''}. The dot marks the key's home note ({chordNameAs(keyName(key), naming)}).</p>

        <button className={mic.listening ? '' : 'primary big'} onClick={() => (mic.listening ? stop() : start())}>
          {mic.listening ? 'Stop' : 'Start listening'}
        </button>
        {mic.error && <p className="error">{mic.error}</p>}
      </div>
    </section>
  );
}

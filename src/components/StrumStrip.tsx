import { useEffect, useRef, useState } from 'react';
import {
  METERS, Meter, PATTERNS, SLOTS, StrumPattern, clampBpm, counts, customRef, getPattern, isBeatSlot,
  isValidStrokes, slotAt, slotMs, tapTempo,
} from '../lib/strum';
import { audioTimeFor, tickAt, unlockTick } from '../lib/tick';
import './strum.css';

export const ARROW: Record<string, string> = { D: '↓', U: '↑', '-': '·', x: '✕' };
const STROKE_NAME: Record<string, string> = { D: 'down', U: 'up', '-': 'rest', x: 'mute' };

interface StripProps {
  pattern: StrumPattern;
  bpm: number;
  /** Animate the current slot (auto-scroll is playing, or practice is on). */
  running: boolean;
  /** Play a tick on every beat. */
  click: boolean;
  /** The section this pattern is for, if it differs from the song's. */
  sectionName?: string;
  practice: boolean;
  onPractice: () => void;
}

export function StrumStrip({ pattern, bpm, running, click, sectionName, practice, onPractice }: StripProps) {
  const [slot, setSlot] = useState(-1);
  const live = useRef({ pattern, bpm, click });
  live.current = { pattern, bpm, click };

  useEffect(() => {
    if (!running) { setSlot(-1); return; }
    const t0 = performance.now();
    let raf = 0;
    let shown = -1;
    let nextTick = 0; // index of the next slot whose tick is not scheduled yet
    const frame = (now: number) => {
      const { pattern: pt, bpm: b, click: c } = live.current;
      const ms = slotMs(pt.meter, b);
      const s = slotAt(now - t0, pt.meter, b);
      if (s !== shown) { shown = s; setSlot(s); }
      if (c) {
        // Schedule ticks a little ahead on the audio clock so they stay steady between frames.
        while (t0 + nextTick * ms < now + 120) {
          const k = nextTick++;
          const at = t0 + k * ms;
          const when = audioTimeFor(at);
          const idx = k % SLOTS[pt.meter];
          if (when !== null && at >= now - 30 && isBeatSlot(pt.meter, idx)) tickAt(when, idx === 0);
        }
      } else {
        nextTick = Math.floor((now - t0) / ms) + 1;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [running]);

  const labels = counts(pattern.meter);
  return (
    <div className={`strum-strip ${running ? 'running' : ''}`} data-testid="strum-strip" role="group" aria-label={`Strumming pattern: ${pattern.name}`}>
      <div className="strum-top">
        <span className="strum-name" title={pattern.hint}>
          {pattern.name}
          {sectionName ? <small> · {sectionName}</small> : null}
        </span>
        <button className="strum-practice portrait-only" aria-pressed={practice} onClick={onPractice} title="Practise the pattern without scrolling">
          {practice ? '❚❚ Stop' : '▶ Practice'}
        </button>
      </div>
      <ol className="strum-slots">
        {pattern.strokes.split('').map((st, i) => (
          <li key={i} className={`slot s-${st === '-' ? 'rest' : st === 'x' ? 'mute' : st === 'D' ? 'down' : 'up'} ${isBeatSlot(pattern.meter, i) ? 'beat' : ''} ${i === slot ? 'now' : ''}`}
            aria-label={`${labels[i]}: ${STROKE_NAME[st]}`}>
            <span className="arrow" aria-hidden="true">{ARROW[st]}</span>
            <span className="count" aria-hidden="true">{labels[i]}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

const NEXT: Record<string, string> = { D: 'U', U: '-', '-': 'x', x: 'D' };

interface ToolsProps {
  /** Reference of the song's pattern (built-in id or custom). */
  patternRef: string;
  bpm: number;
  click: boolean;
  onPattern: (ref: string) => void;
  onBpm: (n: number) => void;
  onClick: (on: boolean) => void;
}

const MAKE = '__make__';

/** Pattern picker, tempo and click for the portrait tools row, plus the "make your own" editor. */
export function StrumTools({ patternRef, bpm, click, onPattern, onBpm, onClick }: ToolsProps) {
  const current = getPattern(patternRef);
  const [draft, setDraft] = useState<{ meter: Meter; strokes: string } | null>(null);
  const taps = useRef<number[]>([]);

  const openEditor = () => setDraft({ meter: current?.meter ?? '4/4', strokes: current?.strokes ?? 'D-DU-UDU' });
  const tap = () => {
    const now = performance.now();
    const last = taps.current[taps.current.length - 1];
    taps.current = last !== undefined && now - last > 2000 ? [now] : [...taps.current, now].slice(-4);
    const t = tapTempo(taps.current);
    if (t) onBpm(t);
  };

  return (
    <>
      <label className="group strum-pick">
        Strum
        <select aria-label="Strumming pattern" value={current ? patternRef : ''}
          onChange={(e) => (e.target.value === MAKE ? openEditor() : onPattern(e.target.value))}>
          {PATTERNS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          {current && current.id.startsWith('custom:') && <option value={patternRef}>My pattern</option>}
          <option value={MAKE}>Make your own…</option>
        </select>
      </label>
      <div className="group" aria-label="Strum tempo">
        <button aria-label="Slower strum" onClick={() => onBpm(clampBpm(bpm - 5))}>−</button>
        <input className="bpm" type="number" inputMode="numeric" aria-label="Beats per minute" min={40} max={200} value={bpm}
          onChange={(e) => { const n = Number(e.target.value); if (n) onBpm(clampBpm(n)); }} />
        <span>bpm</span>
        <button aria-label="Faster strum" onClick={() => onBpm(clampBpm(bpm + 5))}>+</button>
        <button onClick={tap} title="Tap along to set the tempo">Tap</button>
      </div>
      <button className={`strum-click ${click ? 'on' : ''}`} role="switch" aria-checked={click} title="Play a tick on every beat"
        onClick={() => { if (!click) unlockTick(); onClick(!click); }}>
        Click {click ? 'on' : 'off'}
      </button>
      {draft && (
        <div className="strum-editor" role="group" aria-label="Make your own strumming pattern">
          <label>
            Beats per bar
            <select aria-label="Meter" value={draft.meter} onChange={(e) => {
              const meter = e.target.value as Meter;
              setDraft({ meter, strokes: draft.strokes.slice(0, SLOTS[meter]).padEnd(SLOTS[meter], '-') });
            }}>
              {METERS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <ol className="strum-slots editable">
            {draft.strokes.split('').map((st, i) => (
              <li key={i} className={`slot ${isBeatSlot(draft.meter, i) ? 'beat' : ''}`}>
                <button aria-label={`Slot ${counts(draft.meter)[i]}: ${STROKE_NAME[st]}. Tap to change`}
                  onClick={() => setDraft({ ...draft, strokes: draft.strokes.slice(0, i) + NEXT[st] + draft.strokes.slice(i + 1) })}>
                  {ARROW[st]}
                </button>
                <span className="count" aria-hidden="true">{counts(draft.meter)[i]}</span>
              </li>
            ))}
          </ol>
          <p className="hint">Tap a slot to change it: down, up, rest, mute.</p>
          <div className="strum-editor-actions">
            <button onClick={() => setDraft(null)}>Cancel</button>
            <button className="primary" disabled={!isValidStrokes(draft.meter, draft.strokes)}
              onClick={() => { onPattern(customRef(draft.meter, draft.strokes)); setDraft(null); }}>Save</button>
          </div>
        </div>
      )}
    </>
  );
}

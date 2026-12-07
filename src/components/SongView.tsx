import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Song, SongPrefs } from '../lib/song';
import { viewSong } from '../lib/song';
import { findSections } from '../lib/sections';
import { AlignMode, SLOTS, beatToCol, displayCol, layoutRow, lineWidth, nudge } from '../lib/nudge';
import { ARRANGEMENT_LABELS, Arrangement } from '../lib/theory/arrangement';
import { keyName, keyUsesFlats } from '../lib/theory/key';
import { noteName, formatChord } from '../lib/theory/chord';
import { guitar } from '../instruments/guitar';
import { ChordDiagram } from './ChordDiagram';
import { useAutoScroll } from './useAutoScroll';
import { SidePanel } from './SidePanel';

interface Props {
  song: Song;
  library: Song[];
  align: AlignMode;
  speed: number;
  fontSize: number;
  onChange: (s: Song) => void;
  onAlign: (a: AlignMode) => void;
  onSpeed: (n: number) => void;
  onFontSize: (n: number) => void;
  onOpen: (id: string) => void;
  onFindSong: (title: string, artist: string) => void;
}

const START_CHOICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].flatMap((pc) => [noteName(pc, pc === 10 || pc === 3 || pc === 8), noteName(pc, pc === 10 || pc === 3 || pc === 8) + 'm']);

export function SongView(p: Props) {
  const { song, align } = p;
  const view = useMemo(() => viewSong(song), [song]);
  const sections = useMemo(() => findSections(song.lines), [song.lines]);
  const chartRef = useRef<HTMLDivElement>(null);
  const { playing, setPlaying, jumpNote } = useAutoScroll(chartRef, sections, p.speed);
  const [editing, setEditing] = useState(false);
  const [sel, setSel] = useState<{ li: number; ci: number } | null>(null);

  const setPrefs = (patch: Partial<SongPrefs>) => p.onChange({ ...song, prefs: { ...song.prefs, ...patch }, updatedAt: Date.now() });

  const move = useCallback(
    (dir: -1 | 1) => {
      if (!sel) return;
      const lines = song.lines.map((l, i) => (i === sel.li ? nudge(l, sel.ci, dir, align) : l));
      p.onChange({ ...song, lines, updatedAt: Date.now() });
    },
    [sel, song, align, p],
  );

  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); move(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); move(1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, move]);

  const refSections = new Set(sections.filter((s) => s.refTo !== undefined).map((s) => s.start));
  const changedKey = song.prefs.startChord || song.prefs.transpose;
  const flats = keyUsesFlats(view.key);

  return (
    <div className="song">
      <header className="song-head">
        <div>
          <h2>{song.title}</h2>
          <p>{song.artist}</p>
        </div>
        <div className="key-badge" title="Key">
          Key {keyName(view.key)}
          {changedKey ? <small> (was {keyName(view.originalKey)})</small> : null}
        </div>
      </header>

      <div className="tools" role="toolbar" aria-label="Song tools">
        <div className="seg" role="radiogroup" aria-label="Version">
          {(Object.keys(ARRANGEMENT_LABELS) as Arrangement[]).map((a) => (
            <button key={a} role="radio" aria-checked={song.prefs.arrangement === a} title={ARRANGEMENT_LABELS[a].hint}
              className={song.prefs.arrangement === a ? 'on' : ''} onClick={() => setPrefs({ arrangement: a })}>
              {ARRANGEMENT_LABELS[a].name}
            </button>
          ))}
        </div>

        <div className="group" aria-label="Key">
          <button aria-label="Key down" onClick={() => setPrefs({ transpose: song.prefs.transpose - 1, startChord: undefined })}>♭</button>
          <span className="val">{song.prefs.startChord ? '—' : `${song.prefs.transpose > 0 ? '+' : ''}${song.prefs.transpose}`}</span>
          <button aria-label="Key up" onClick={() => setPrefs({ transpose: song.prefs.transpose + 1, startChord: undefined })}>♯</button>
          {changedKey ? <button onClick={() => setPrefs({ transpose: 0, startChord: undefined })}>Reset</button> : null}
        </div>

        <label className="group">
          Start on
          <select value={song.prefs.startChord ?? ''} onChange={(e) => setPrefs({ startChord: e.target.value || undefined, transpose: 0 })}>
            <option value="">(original)</option>
            {START_CHOICES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>

        {song.prefs.startChord && (
          <div className="seg" role="radiogroup" aria-label="How to change">
            <button role="radio" aria-checked={song.prefs.startMode === 'shift'} className={song.prefs.startMode === 'shift' ? 'on' : ''}
              onClick={() => setPrefs({ startMode: 'shift' })} title="Every chord moves by the same amount, so the song sounds the same, just higher or lower.">
              A: Move everything
            </button>
            <button role="radio" aria-checked={song.prefs.startMode === 'fit'} className={song.prefs.startMode === 'fit' ? 'on' : ''}
              onClick={() => setPrefs({ startMode: 'fit' })} title="Keeps your chosen chord and picks chords that belong with it, so some chords may change type.">
              B: Fit to new key
            </button>
          </div>
        )}

        <div className="seg" role="radiogroup" aria-label="Chord positions">
          <button role="radio" aria-checked={align === 'char'} className={align === 'char' ? 'on' : ''} onClick={() => p.onAlign('char')} title="Chords sit over letters">Letters</button>
          <button role="radio" aria-checked={align === 'beat'} className={align === 'beat' ? 'on' : ''} onClick={() => p.onAlign('beat')} title="Chords snap to beats">Beats</button>
        </div>

        <div className="group" aria-label="Text size">
          <button aria-label="Smaller text" onClick={() => p.onFontSize(Math.max(11, p.fontSize - 1))}>A−</button>
          <button aria-label="Larger text" onClick={() => p.onFontSize(Math.min(28, p.fontSize + 1))}>A+</button>
        </div>
      </div>

      {song.prefs.startChord && (
        <p className="mode-hint">
          {song.prefs.startMode === 'shift'
            ? 'Mode A: every chord moved by the same amount. Same song, different pitch.'
            : view.substitutions.length
              ? `Mode B: fitted to ${keyName(view.key)}. Changed: ${view.substitutions.map((s) => `${formatChord(s.from, flats)} → ${formatChord(s.to, flats)}`).join(', ')}.`
              : `Mode B: fitted to ${keyName(view.key)}. No chord types needed changing.`}
        </p>
      )}

      <div className="song-body">
        <div className={`chart ${editing ? 'editing' : ''} ${align}`} ref={chartRef} style={{ fontSize: p.fontSize }} data-testid="chart">
          {song.lines.map((line, li) => {
            if (line.kind === 'blank') return <div key={line.id} data-line={li} className="blank" />;
            if (line.kind === 'section')
              return (
                <div key={line.id} data-line={li} className={`section ${refSections.has(li) ? 'ref' : ''}`}>
                  {line.text}
                  {refSections.has(li) && <span className="ref-tag">↑ written out above</span>}
                </div>
              );
            if (line.kind === 'text') return <div key={line.id} data-line={li} className="note-line">{line.text}</div>;
            const names = view.names[li];
            const cols = layoutRow(line.chords.map((c, ci) => ({ name: names[ci], col: displayCol(c, line, align) })));
            const w = lineWidth(line);
            return (
              <div key={line.id} data-line={li} className="line">
                {line.chords.length > 0 && (
                  <div className="chords">
                    {editing && align === 'beat' &&
                      Array.from({ length: SLOTS }, (_, s) => (
                        <span key={s} className={`tick ${s % 2 === 0 ? 'beat' : ''} ${s === SLOTS / 2 ? 'bar' : ''}`} style={{ left: `${beatToCol(s, w)}ch` }} />
                      ))}
                    {line.chords.map((_, ci) => (
                      <button
                        key={ci}
                        tabIndex={editing ? 0 : -1}
                        className={`chord ${sel?.li === li && sel.ci === ci ? 'sel' : ''}`}
                        style={{ left: `${cols[ci]}ch` }}
                        onClick={() => editing && setSel({ li, ci })}
                      >
                        {names[ci]}
                      </button>
                    ))}
                  </div>
                )}
                {line.text && <div className="lyric">{line.text}</div>}
              </div>
            );
          })}
          <div className="chart-end" />
        </div>

        <SidePanel song={song} view={view} library={p.library} onOpen={p.onOpen} onFindSong={p.onFindSong}>
          <div className="diagrams">
            {view.used.map((n) => <ChordDiagram key={n} name={n} instrument={guitar} />)}
          </div>
        </SidePanel>
      </div>

      {jumpNote && <div className="jump-note" role="status">{jumpNote}</div>}

      <div className="playbar">
        {editing ? (
          <>
            <button aria-label="Move chord left" disabled={!sel} onClick={() => move(-1)}>◀</button>
            <span className="val">{sel ? `${view.names[sel.li][sel.ci]} · ${align === 'char' ? 'by letter' : 'by beat'}` : 'Tap a chord'}</span>
            <button aria-label="Move chord right" disabled={!sel} onClick={() => move(1)}>▶</button>
            <button className="primary" onClick={() => { setEditing(false); setSel(null); }}>Done</button>
          </>
        ) : (
          <>
            <button className="primary" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause scrolling' : 'Start scrolling'}>
              {playing ? '❚❚ Pause' : '▶ Scroll'}
            </button>
            <button aria-label="Slower" onClick={() => p.onSpeed(Math.max(5, p.speed - 5))}>−</button>
            <span className="val">{p.speed} px/s</span>
            <button aria-label="Faster" onClick={() => p.onSpeed(Math.min(200, p.speed + 5))}>+</button>
            <button onClick={() => { setPlaying(false); setEditing(true); }}>Move chords</button>
          </>
        )}
      </div>
    </div>
  );
}

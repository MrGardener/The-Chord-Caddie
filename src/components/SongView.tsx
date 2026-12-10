import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Song, SongPrefs } from '../lib/song';
import { viewSong } from '../lib/song';
import { findSections } from '../lib/sections';
import { DEFAULT_BPM, PATTERNS, StrumPrefs, activePatternRef, getPattern } from '../lib/strum';
import { unlockTick } from '../lib/tick';
import { StrumStrip, StrumTools } from './StrumStrip';
import { AlignMode, SLOTS, beatToCol, displayCol, layoutRow, lineWidth, nudge } from '../lib/nudge';
import { ARRANGEMENT_LABELS, Arrangement } from '../lib/theory/arrangement';
import { keyName, keyUsesFlats } from '../lib/theory/key';
import { noteName, formatChord, canonicalChordName, chordNameAs, ChordNaming } from '../lib/theory/chord';
import { parseChart } from '../lib/parse/chart';
import { parseChord } from '../lib/theory/chord';
import { PreviewButton } from './PreviewButton';
import './info.css';
import { addChord, deleteChord, renameChord, songToText } from '../lib/edit';
import { INSTRUMENTS, instrumentById } from '../instruments';
import { ChordDiagram } from './ChordDiagram';
import { lineAt, useAutoScroll } from './useAutoScroll';
import { useWakeLock } from './useWakeLock';
import { SidePanel } from './SidePanel';
import { SingCheck, SongChord } from './SingCheck';
import { FindMyKey } from './Voice';
import { VoiceRange, wrapShift } from '../lib/voice';
import './info.css';
import './setlists.css';

interface Props {
  song: Song;
  library: Song[];
  align: AlignMode;
  speed: number;
  /** Seconds to count in before scrolling starts. */
  startDelay: number;
  fontSize: number;
  /** How chord names are shown: C D E or Do Re Mi. */
  naming: ChordNaming;
  onNaming: (n: ChordNaming) => void;
  /** Play a tick on every strumming beat. */
  strumClick: boolean;
  onStrumClick: (on: boolean) => void;
  /** Instrument for the chord diagrams. */
  chordInstrument: string;
  onChordInstrument: (id: string) => void;
  onShowChord: (name: string) => void;
  onChange: (s: Song) => void;
  /** Open the "About this song" screen. */
  onInfo?: () => void;
  onAlign: (a: AlignMode) => void;
  onSpeed: (n: number) => void;
  onStartDelay: (n: number) => void;
  onFontSize: (n: number) => void;
  onOpen: (id: string) => void;
  onFindSong: (title: string, artist: string) => void;
  /** The owner's stored voice range, for "Find my key". */
  voiceRange?: VoiceRange;
  /** Open the screen where the voice range is set up. */
  onSetupVoice?: () => void;
  /** Offer "Add to setlist" for this song. */
  onAddToSetlist?: () => void;
  /** When given, a star shows in the portrait header. */
  onToggleFavorite?: () => void;
  /** Set while a setlist is being played. */
  setlist?: {
    name: string;
    /** Position, starting at 0. */
    index: number;
    total: number;
    /** Title of the next song, if there is one. */
    nextTitle?: string;
    hasPrev: boolean;
    onPrev: () => void;
    onNext: () => void;
    onExit: () => void;
  };
}

const START_CHOICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].flatMap((pc) => [noteName(pc, pc === 10 || pc === 3 || pc === 8), noteName(pc, pc === 10 || pc === 3 || pc === 8) + 'm']);

export function SongView(p: Props) {
  const { song, align } = p;
  const naming = p.naming;
  const view = useMemo(() => viewSong(song, { naming }), [song, naming]);
  const nm = (name: string) => chordNameAs(name, naming);
  const sections = useMemo(() => findSections(song.lines), [song.lines]);
  const chartRef = useRef<HTMLDivElement>(null);
  const { playing, setPlaying, jumpNote } = useAutoScroll(chartRef, sections, p.speed);
  const [editing, setEditing] = useState(false);
  const [sel, setSel] = useState<{ li: number; ci: number } | null>(null);
  const [textEdit, setTextEdit] = useState<{ text: string; title: string; artist: string } | null>(null);
  const chProbe = useRef<HTMLSpanElement>(null);
  useWakeLock(true); // keep the screen on while a song is open

  // Landscape is for playing: going back to portrait leaves full screen.
  useEffect(() => {
    const portrait = window.matchMedia('(orientation: portrait)');
    const onTurn = () => { if (portrait.matches && document.fullscreenElement) document.exitFullscreen().catch(() => undefined); };
    portrait.addEventListener('change', onTurn);
    return () => portrait.removeEventListener('change', onTurn);
  }, []);

  // Count-in: seconds left before scrolling starts, or null.
  const [countdown, setCountdown] = useState<number | null>(null);
  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) { setCountdown(null); setPlaying(true); return; }
    const t = window.setTimeout(() => setCountdown(countdown - 1), 1000);
    return () => window.clearTimeout(t);
  }, [countdown, setPlaying]);

  // Landscape: tap the song to pause or continue. Drags (scrolling by hand) are not taps.
  const [tapNote, setTapNote] = useState('');
  useEffect(() => {
    if (!tapNote) return;
    const t = window.setTimeout(() => setTapNote(''), 1500);
    return () => window.clearTimeout(t);
  }, [tapNote]);
  const tapChart = () => {
    if (editing || !window.matchMedia('(orientation: landscape)').matches) return;
    if (playing || countdown !== null) setTapNote('❚❚ Paused · tap to continue');
    toggleScroll();
  };

  const toggleScroll = () => {
    if (countdown !== null) { setCountdown(null); return; } // cancel the count-in
    if (playing) { setPlaying(false); return; }
    if (window.matchMedia('(orientation: landscape)').matches && !document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
    if (p.strumClick) unlockTick();
    if (p.startDelay > 0) setCountdown(p.startDelay);
    else setPlaying(true);
  };

  // At the end of a song in a setlist: offer the next song rather than jumping to it.
  const [offerNext, setOfferNext] = useState(false);
  const wasPlaying = useRef(false);
  useEffect(() => {
    const el = chartRef.current;
    if (wasPlaying.current && !playing && p.setlist?.nextTitle && el && el.scrollTop + el.clientHeight >= el.scrollHeight - 2) setOfferNext(true);
    if (playing) setOfferNext(false);
    wasPlaying.current = playing;
  }, [playing, p.setlist?.nextTitle]);

  const setPrefs = (patch: Partial<SongPrefs>) => p.onChange({ ...song, prefs: { ...song.prefs, ...patch }, updatedAt: Date.now() });

  // Strumming: the song's pattern, with optional overrides for sections.
  const strum = song.prefs.strum;
  const bpm = strum?.bpm ?? DEFAULT_BPM;
  const songRef = activePatternRef(strum, song.lines);
  const setStrum = (patch: Partial<StrumPrefs>) =>
    setPrefs({ strum: { pattern: songRef, bpm, sections: strum?.sections, ...patch } });
  const setSectionStrum = (key: string, ref: string) => {
    const sections = { ...strum?.sections };
    if (ref) sections[key] = ref; else delete sections[key];
    setStrum({ sections: Object.keys(sections).length ? sections : undefined });
  };
  const [practice, setPractice] = useState(false);
  const [readLine, setReadLine] = useState(0);
  useEffect(() => {
    const el = chartRef.current;
    if (!el || editing || textEdit) return;
    const onScroll = () => {
      const lines = Array.from(el.querySelectorAll<HTMLElement>('[data-line]'));
      if (lines.length) setReadLine(lineAt(el, lines));
    };
    onScroll();
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [editing, textEdit, song.lines]);
  // Voice: "Find my key" and the sing check.
  const [singOpen, setSingOpen] = useState(false);
  const [keyOpen, setKeyOpen] = useState(false);
  const singChords: SongChord[] = useMemo(
    () => song.lines.flatMap((l, li) => l.chords.flatMap((_, ci) => {
      const label = view.names[li]?.[ci];
      const chord = label ? parseChord(label) : null;
      return chord ? [{ label, chord, line: li }] : [];
    })),
    [song.lines, view],
  );
  /** How far the song is moved from its original key right now (-6..+6). */
  const shift = wrapShift(view.key.tonic - view.originalKey.tonic);
  const keyAfter = (d: number) => nm(keyName({ tonic: (view.key.tonic + d + 120) % 12, mode: view.key.mode }));
  const readSection = [...sections].reverse().find((s) => s.start <= readLine);
  const sectionOverride = readSection && getPattern(strum?.sections?.[readSection.key]) ? readSection : undefined;
  const activePattern = getPattern(activePatternRef(strum, song.lines, readSection?.key)) ?? PATTERNS[0];
  const sectionByStart = new Map(sections.map((s) => [s.start, s]));

  const move = useCallback(
    (dir: -1 | 1) => {
      if (!sel) return;
      const lines = song.lines.map((l, i) => (i === sel.li ? nudge(l, sel.ci, dir, align) : l));
      p.onChange({ ...song, lines, updatedAt: Date.now() });
    },
    [sel, song, align, p],
  );

  const setLine = (li: number, f: (l: Song['lines'][number]) => Song['lines'][number]) =>
    p.onChange({ ...song, lines: song.lines.map((l, i) => (i === li ? f(l) : l)), updatedAt: Date.now() });

  /** Ask for a chord name; null if cancelled or not a chord. */
  const askChord = (question: string, current = '') => {
    const v = window.prompt(question, current)?.trim();
    if (!v) return null;
    const letters = canonicalChordName(v);
    if (!letters) {
      window.alert(`"${v}" is not a chord name. Try something like G, Am, D7, F#m or C/E (or Sol, Lam, Re7, Fa#m, Do/Mi).`);
      return null;
    }
    return letters; // songs keep letter names; the display naming is a setting
  };

  const changeSel = () => {
    if (!sel) return;
    const name = askChord('Change chord to:', nm(song.lines[sel.li].chords[sel.ci].chord));
    if (name) setLine(sel.li, (l) => renameChord(l, sel.ci, name));
  };

  const deleteSel = () => {
    if (!sel) return;
    setLine(sel.li, (l) => deleteChord(l, sel.ci));
    setSel(null);
  };

  /** Tap on a line while editing: add a chord above the letter that was tapped. */
  const addAt = (li: number, e: React.MouseEvent<HTMLDivElement>) => {
    const ch = chProbe.current?.getBoundingClientRect().width || 10;
    const col = Math.max(0, Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / ch));
    const word = song.lines[li].text.slice(col).split(/\s/)[0];
    const name = askChord(word ? `Add a chord above "${word}":` : 'Add a chord here:');
    if (!name) return;
    setLine(li, (l) => addChord(l, col, name));
    setSel(null);
  };

  const saveText = () => {
    if (!textEdit) return;
    p.onChange({
      ...song,
      title: textEdit.title.trim() || song.title,
      artist: textEdit.artist.trim(),
      lines: parseChart(textEdit.text).lines,
      updatedAt: Date.now(),
    });
    setTextEdit(null);
    setSel(null);
  };

  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); move(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); move(1); }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSel(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, move, deleteSel]);

  const alignToggle = (
  <div className="seg" role="radiogroup" aria-label="Chord positions">
          <button role="radio" aria-checked={align === 'char'} className={align === 'char' ? 'on' : ''} onClick={() => p.onAlign('char')} title="Chords sit over letters">Letters</button>
          <button role="radio" aria-checked={align === 'beat'} className={align === 'beat' ? 'on' : ''} onClick={() => p.onAlign('beat')} title="Chords snap to beats">Beats</button>
        </div>
  );

  const refSections = new Set(sections.filter((s) => s.refTo !== undefined).map((s) => s.start));
  const changedKey = song.prefs.startChord || song.prefs.transpose;
  const flats = keyUsesFlats(view.key);

  return (
    <div className={`song ${editing || textEdit ? 'edit' : 'play-mode'} ${(singOpen || keyOpen) && !editing && !textEdit ? 'voice-open' : ''}`}>
      <header className="song-head">
        {song.artworkUrl && <img className="song-art" src={song.artworkUrl} alt="" width={44} height={44} onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
        <div className="head-text">
          <h2>{song.title}</h2>
          <p>{song.artist}</p>
          {song.previewUrl && <PreviewButton url={song.previewUrl} />}
        </div>
        <div className="head-side">
        {p.onToggleFavorite && (
          <button
            className={`icon star portrait-only ${song.favorite ? 'on' : ''}`}
            aria-pressed={!!song.favorite}
            aria-label={song.favorite ? 'Remove from favorites' : 'Add to favorites'}
            onClick={p.onToggleFavorite}
          >
            {song.favorite ? '★' : '☆'}
          </button>
        )}
        {p.onInfo && <button className="info-btn" onClick={p.onInfo}>Info</button>}
        <div className="key-badge" title="Key">
          Key {nm(keyName(view.key))}
          {changedKey ? <small> (was {nm(keyName(view.originalKey))})</small> : null}
        </div>
        </div>
      </header>

      {!editing && p.setlist && (
        <div className="setlist-bar portrait-only" role="group" aria-label="Setlist">
          <span className="where">Setlist: {p.setlist.name} · {p.setlist.index + 1} of {p.setlist.total}</span>
          <button disabled={!p.setlist.hasPrev} onClick={p.setlist.onPrev}>◀ Previous song</button>
          <button disabled={!p.setlist.nextTitle} onClick={p.setlist.onNext}>Next song ▶</button>
          <button onClick={p.setlist.onExit}>End setlist</button>
        </div>
      )}

      {!editing && (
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
            {START_CHOICES.map((c) => <option key={c} value={c}>{nm(c)}</option>)}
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

        {alignToggle}

        {p.onAddToSetlist && <button onClick={p.onAddToSetlist}>Add to setlist</button>}

        {p.voiceRange
          ? <button aria-pressed={keyOpen} onClick={() => { setPlaying(false); setSingOpen(false); setKeyOpen(!keyOpen); }}>Find my key</button>
          : p.onSetupVoice && <button onClick={p.onSetupVoice}>Set up your voice first</button>}
        <button aria-pressed={singOpen} onClick={() => { setKeyOpen(false); setSingOpen(!singOpen); }}>Sing check</button>

        <div className="seg" role="radiogroup" aria-label="Chord names">
          <button role="radio" aria-checked={naming === 'letters'} className={naming === 'letters' ? 'on' : ''} onClick={() => p.onNaming('letters')} title="Show chords as C D E">C D E</button>
          <button role="radio" aria-checked={naming === 'solfege'} className={naming === 'solfege' ? 'on' : ''} onClick={() => p.onNaming('solfege')} title="Show chords as Do Re Mi">Do Re Mi</button>
        </div>

        <label className="group" title="Time to get ready after pressing Scroll">
          Start after
          <select aria-label="Start after" value={p.startDelay} onChange={(e) => p.onStartDelay(Number(e.target.value))}>
            {[0, 2, 3, 5, 8, 10, 15].map((n) => <option key={n} value={n}>{n ? `${n} s` : 'Off'}</option>)}
          </select>
        </label>

        <StrumTools patternRef={songRef} bpm={bpm} click={p.strumClick}
          onPattern={(ref) => setStrum({ pattern: ref })} onBpm={(n) => setStrum({ bpm: n })} onClick={p.onStrumClick} />

        <div className="group" aria-label="Text size">
          <button aria-label="Smaller text" onClick={() => p.onFontSize(Math.max(11, p.fontSize - 1))}>A−</button>
          <button aria-label="Larger text" onClick={() => p.onFontSize(Math.min(28, p.fontSize + 1))}>A+</button>
        </div>
      </div>

      )}

      {editing && (
        <>
          <div className="tools">{alignToggle}</div>
          <p className="mode-hint edit-hint">
            Editing the saved chords (original key). Tap a chord to move, change or delete it. Tap above a word to add a chord.
          </p>
        </>
      )}

      {!editing && song.prefs.startChord && (
        <p className="mode-hint">
          {song.prefs.startMode === 'shift'
            ? 'Mode A: every chord moved by the same amount. Same song, different pitch.'
            : view.substitutions.length
              ? `Mode B: fitted to ${nm(keyName(view.key))}. Changed: ${view.substitutions.map((s) => `${formatChord(s.from, flats, naming)} → ${formatChord(s.to, flats, naming)}`).join(', ')}.`
              : `Mode B: fitted to ${nm(keyName(view.key))}. No chord types needed changing.`}
        </p>
      )}

      {textEdit ? (
        <div className="text-edit">
          <div className="row">
            <input aria-label="Title" placeholder="Title" value={textEdit.title} onChange={(e) => setTextEdit({ ...textEdit, title: e.target.value })} />
            <input aria-label="Artist" placeholder="Artist" value={textEdit.artist} onChange={(e) => setTextEdit({ ...textEdit, artist: e.target.value })} />
          </div>
          <p className="hint">Chords go on their own line, above the words. Sections go in brackets, like [Chorus]. Delete any line you don't want.</p>
          <textarea aria-label="Song text" spellCheck={false} value={textEdit.text} onChange={(e) => setTextEdit({ ...textEdit, text: e.target.value })} />
        </div>
      ) : (
      <div className="song-body">
        {!editing && (
          <StrumStrip pattern={activePattern} bpm={bpm} running={playing || practice} click={p.strumClick}
            sectionName={sectionOverride?.name} practice={practice}
            onPractice={() => { if (!practice && p.strumClick) unlockTick(); setPractice(!practice); }} />
        )}
        <div className={`chart ${editing ? 'editing' : ''} ${align}`} ref={chartRef} style={{ fontSize: p.fontSize }} data-testid="chart" onClick={tapChart}>
          <span ref={chProbe} className="ch-probe" aria-hidden="true">0</span>
          {song.lines.map((line, li) => {
            if (line.kind === 'blank') return <div key={line.id} data-line={li} className="blank" />;
            if (line.kind === 'section')
              return (
                <div key={line.id} data-line={li} className={`section ${refSections.has(li) ? 'ref' : ''}`}>
                  {line.text}
                  {refSections.has(li) && <span className="ref-tag">↑ written out above</span>}
                  {!editing && sectionByStart.get(li)?.hasBody && sectionByStart.get(li)?.refTo === undefined && (
                    <label className="strum-sec portrait-only" onClick={(e) => e.stopPropagation()}>
                      Strum:{' '}
                      <select aria-label={`Strum for ${line.text}`} value={strum?.sections?.[sectionByStart.get(li)!.key] ?? ''}
                        onChange={(e) => setSectionStrum(sectionByStart.get(li)!.key, e.target.value)}>
                        <option value="">same as song</option>
                        {PATTERNS.map((pt) => <option key={pt.id} value={pt.id}>{pt.name}</option>)}
                        {strum?.sections?.[sectionByStart.get(li)!.key]?.startsWith('custom:') && (
                          <option value={strum.sections[sectionByStart.get(li)!.key]}>My pattern</option>
                        )}
                      </select>
                    </label>
                  )}
                </div>
              );
            if (line.kind === 'text') return <div key={line.id} data-line={li} className="note-line">{line.text}</div>;
            const names = editing ? line.chords.map((c) => nm(c.chord)) : view.names[li];
            const cols = layoutRow(line.chords.map((c, ci) => ({ name: names[ci], col: displayCol(c, line, align) })));
            const w = lineWidth(line);
            return (
              <div key={line.id} data-line={li} className="line" onClick={editing ? (e) => addAt(li, e) : undefined}>
                {(line.chords.length > 0 || editing) && (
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
                        onClick={(e) => { if (!editing) return; e.stopPropagation(); setSel({ li, ci }); }}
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

        {!editing && (
        <SidePanel song={song} view={view} library={p.library} onOpen={p.onOpen} onFindSong={p.onFindSong}>
          <label className="diagram-head">
            Shapes for
            <select aria-label="Chord shapes for" value={p.chordInstrument} onChange={(e) => p.onChordInstrument(e.target.value)}>
              {INSTRUMENTS.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </label>
          <p className="hint">Numbers are fingers: 1 index, 2 middle, 3 ring, 4 pinky.{p.chordInstrument === 'charango' && ' Each double line is a pair of strings: press both.'} Tap a chord to see how to play it.</p>
          <div className="diagrams">
            {view.usedLetters.map((n, i) => <ChordDiagram key={n} name={n} label={view.used[i]} instrument={instrumentById(p.chordInstrument)} onOpen={() => p.onShowChord(n)} />)}
          </div>
        </SidePanel>
        )}
      </div>
      )}

      {jumpNote && !tapNote && <div className="jump-note" role="status">{jumpNote}</div>}
      {tapNote && <div className="jump-note" role="status">{tapNote}</div>}
      {countdown !== null && countdown > 0 && (
        <div className="count-in" role="status" aria-live="assertive">
          <span>{countdown}</span>
          <small>Get ready…</small>
        </div>
      )}

      {offerNext && !editing && p.setlist?.nextTitle && (
        <button className="setlist-next" onClick={() => { setOfferNext(false); p.setlist?.onNext(); }}>Next: {p.setlist.nextTitle} ▶</button>
      )}

      {!editing && !textEdit && keyOpen && p.voiceRange && (
        <div className="portrait-only">
          <FindMyKey
            naming={naming}
            range={p.voiceRange}
            saved={song.prefs.voice}
            shift={shift}
            keyAfter={keyAfter}
            hasStartChord={!!song.prefs.startChord}
            onMeasured={(span) => setPrefs({ voice: { ...span, shift } })}
            onApply={(d) => setPrefs({ transpose: wrapShift(shift + d), startChord: undefined })}
            onClose={() => setKeyOpen(false)}
          />
        </div>
      )}
      {!editing && !textEdit && singOpen && (
        <SingCheck embedded naming={naming} onClose={() => setSingOpen(false)}
          song={{ chords: singChords, key: view.key, readLine, scrolling: playing }} />
      )}

      <div className="playbar">
        {textEdit ? (
          <>
            <button onClick={() => setTextEdit(null)}>Cancel</button>
            <button className="primary" onClick={saveText}>Save text</button>
          </>
        ) : editing ? (
          <>
            <button aria-label="Move chord left" disabled={!sel} onClick={() => move(-1)}>◀</button>
            <span className="val">{sel ? nm(song.lines[sel.li].chords[sel.ci]?.chord ?? '') : 'Tap a chord'}</span>
            <button aria-label="Move chord right" disabled={!sel} onClick={() => move(1)}>▶</button>
            <button disabled={!sel} onClick={changeSel}>Change</button>
            <button className="danger" disabled={!sel} onClick={deleteSel}>Delete</button>
            <button onClick={() => setTextEdit({ text: songToText(song.lines, naming), title: song.title, artist: song.artist })}>Edit as text</button>
            <button className="primary" onClick={() => { setEditing(false); setSel(null); }}>Done</button>
          </>
        ) : (
          <>
            {p.setlist && (
              <button className="sl-nav" aria-label="Previous song in setlist" disabled={!p.setlist.hasPrev} onClick={p.setlist.onPrev}>◀</button>
            )}
            <button className="primary" onClick={toggleScroll} aria-label={countdown !== null ? 'Cancel count-in' : playing ? 'Pause scrolling' : 'Start scrolling'}>
              {countdown !== null ? `✕ ${countdown}` : playing ? '❚❚ Pause' : '▶ Scroll'}
            </button>
            <button aria-label="Slower" onClick={() => p.onSpeed(Math.max(5, p.speed - 5))}>−</button>
            <span className="val">{p.speed} px/s</span>
            <button aria-label="Faster" onClick={() => p.onSpeed(Math.min(200, p.speed + 5))}>+</button>
            {p.setlist && (
              <button className="sl-nav" aria-label="Next song in setlist" disabled={!p.setlist.nextTitle} onClick={p.setlist.onNext}>Next ▶</button>
            )}
            <button className="portrait-only" onClick={() => { setPlaying(false); setEditing(true); }}>Edit chords</button>
          </>
        )}
      </div>
    </div>
  );
}

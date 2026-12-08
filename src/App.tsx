import { useEffect, useRef, useState } from 'react';
import { db, onDbWait, DbWait, requestPersistence } from './lib/db';
import { Song, newSong } from './lib/song';
import type { AlignMode } from './lib/nudge';
import { parseChart } from './lib/parse/chart';
import { DEMO_ARTIST, DEMO_CHART, DEMO_TITLE } from './lib/demo';
import { Library } from './components/Library';
import { SongInfo } from './components/SongInfo';
import type { GroupBy } from './lib/library';
import { Importer } from './components/Importer';
import { SongView } from './components/SongView';
import { Tuner } from './components/Tuner';
import { ChordsView } from './components/ChordsView';
import type { ChordNaming } from './lib/theory/chord';
import { Handoff, readHandoff } from './lib/handoff';
import { DuplicateDialog, DuplicateChoice } from './components/DuplicateDialog';
import { DuplicatesView } from './components/DuplicatesView';
import { findDuplicates, DuplicateMatch } from './lib/dupes';
import { replaceSong } from './lib/dupeMerge';
import { LibrarySwitch, LibraryView, SetlistChooser, Setlists } from './components/Setlists';
import { Catalog } from './components/Catalog';
import { songFromCatalog, CatalogSong } from './lib/songCatalog';
import { Setlist, addSongs, newSetlist, nextIndex, prevIndex, withoutSong } from './lib/setlist';

type Tab = 'library' | 'import' | 'song' | 'chords' | 'tuner';

interface Settings { align: AlignMode; speed: number; startDelay: number; fontSize: number; proxy: string; tuning: string; chordInstrument: string; naming: ChordNaming; strumClick: boolean; dismissedDupes?: string[]; groupBy: GroupBy; book: string }
const DEFAULTS: Settings = { align: 'char', speed: 30, startDelay: 5, fontSize: 16, proxy: '', tuning: 'standard', chordInstrument: 'guitar', naming: 'letters', strumClick: false, groupBy: 'az', book: '' };

export function App() {
  // A song sent by the page button or the share sheet arrives in the address.
  const [incoming] = useState<Handoff | null>(() => readHandoff(location));
  const [tab, setTab] = useState<Tab>(incoming ? 'import' : 'library');
  const [songs, setSongs] = useState<Song[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [prefill, setPrefill] = useState<{ title: string; artist: string } | undefined>();
  const [ready, setReady] = useState(false);
  const [dbWait, setDbWait] = useState<DbWait | null>(null);
  const [chordFocus, setChordFocus] = useState<string | undefined>();
  const [infoId, setInfoId] = useState<string | null>(null);
  const [showDupes, setShowDupes] = useState(false);
  const [asking, setAsking] = useState<{ song: Song; match: DuplicateMatch; progress?: string; resolve: (c: DuplicateChoice) => void } | null>(null);
  const [setlists, setSetlists] = useState<Setlist[]>([]);
  const [libView, setLibView] = useState<LibraryView>('songs');
  /** The setlist being played and the position in it. */
  const [playing, setPlaying] = useState<{ setlistId: string; index: number } | null>(null);
  const [addingSong, setAddingSong] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const songsRef = useRef<Song[]>([]);
  songsRef.current = songs;

  useEffect(() => {
    if (incoming) history.replaceState(null, '', location.pathname);
    requestPersistence();
    const stopWatching = onDbWait(setDbWait);
    Promise.all([db.allSongs(), db.getSetting<Settings>('settings'), db.allSetlists()]).then(([all, s, lists]) => {
      setSongs(all);
      setSetlists(lists);
      if (s) setSettings({ ...DEFAULTS, ...s });
      setReady(true);
    });
    return stopWatching;
  }, []);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => {
    const next = { ...settings, [k]: v };
    setSettings(next);
    db.setSetting('settings', next);
  };

  const save = (s: Song) => {
    setSongs((all) => [...all.filter((x) => x.id !== s.id), s]);
    db.putSong(s);
  };

  // Opening a song from anywhere except the setlist's own buttons ends setlist mode.
  const open = (id: string) => { setPlaying(null); setCurrentId(id); setShowDupes(false); setTab('song'); };

  const saveSetlist = (l: Setlist) => {
    setSetlists((all) => [...all.filter((x) => x.id !== l.id), l]);
    db.putSetlist(l);
  };
  const removeSetlist = (id: string) => {
    setSetlists((all) => all.filter((x) => x.id !== id));
    db.deleteSetlist(id);
    if (playing?.setlistId === id) setPlaying(null);
  };
  const playSetlist = (setlistId: string, index: number) => {
    const id = setlists.find((l) => l.id === setlistId)?.songIds[index];
    if (!id) return;
    setPlaying({ setlistId, index });
    setCurrentId(id);
    setShowDupes(false);
    setTab('song');
  };
  const addToSetlist = (songId: string, list: Setlist) => {
    saveSetlist(addSongs(list, [songId]));
    setAddingSong(null);
    setToast(`Added to "${list.name}"`);
    window.setTimeout(() => setToast(''), 2500);
  };

  const remove = (id: string) => {
    db.deleteSong(id);
    // A deleted song is taken out of every setlist (nothing is left pointing at it).
    for (const l of withoutSong(setlists, id)) saveSetlist(l);
    if (playing) setPlaying(null);
    setSongs((all) => all.filter((s) => s.id !== id));
    if (id === currentId) setCurrentId(null);
  };

  /**
   * Saves new songs one by one, asking about any that look like a song already saved (or one earlier in
   * the same batch). Resolves with the songs that ended up saved (a replaced song keeps the old id).
   */
  const addChecked = async (incomingSongs: Song[]): Promise<Song[]> => {
    let working = [...songsRef.current];
    const saved: Song[] = [];
    for (let i = 0; i < incomingSongs.length; i++) {
      const s = incomingSongs[i];
      const [match] = findDuplicates(s, working);
      let choice: DuplicateChoice = 'keep';
      if (match) {
        const progress = incomingSongs.length > 1 ? `${i + 1} of ${incomingSongs.length}` : undefined;
        choice = await new Promise<DuplicateChoice>((resolve) => setAsking({ song: s, match, progress, resolve }));
        setAsking(null);
      }
      if (choice === 'skip') continue;
      const out = choice === 'replace' && match ? replaceSong(match.song, s) : s;
      save(out);
      working = [...working.filter((x) => x.id !== out.id), out];
      saved.push(out);
    }
    return saved;
  };

  const toggleFavorite = (id: string) => {
    const s = songsRef.current.find((x) => x.id === id);
    if (s) save({ ...s, favorite: !s.favorite, updatedAt: Date.now() });
  };

  /** Adds a catalog song through the same duplicate check as every other import. */
  const addFromCatalog = async (c: CatalogSong, favorite: boolean): Promise<Song | undefined> => {
    const [saved] = await addChecked([songFromCatalog(c, { favorite })]);
    return saved;
  };

  const addDemo = () => {
    const parsed = parseChart(DEMO_CHART);
    const s = newSong({ title: DEMO_TITLE, artist: DEMO_ARTIST, lines: parsed.lines });
    save(s);
    open(s.id);
  };

  const current = songs.find((s) => s.id === currentId);
  const playList = playing ? setlists.find((l) => l.id === playing.setlistId) : undefined;
  const infoSong = infoId ? songs.find((s) => s.id === infoId) : undefined;
  const tabs: { id: Tab; label: string; icon: string }[] = [
    { id: 'library', label: 'Songs', icon: '♫' },
    ...(current ? [{ id: 'song' as Tab, label: 'Play', icon: '▶' }] : []),
    { id: 'import', label: 'Add', icon: '+' },
    { id: 'chords', label: 'Chords', icon: '▦' },
    { id: 'tuner', label: 'Tuner', icon: '◎' },
  ];

  return (
    <div className="app">
      <nav className="tabs" aria-label="Main">
        <span className="brand">The Chord Caddie</span>
        {tabs.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => { setShowDupes(false); setInfoId(null); setTab(t.id); }}>
            <span className="ti" aria-hidden="true">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>
      <main>
        {!ready ? (
          <div className="loading" role="status">
            {dbWait === 'blocked' ? (
              <p>Please close other open copies of The Chord Caddie (other tabs or the installed app), then this page will continue.</p>
            ) : dbWait === 'slow' ? (
              <p>Your songs are taking a while to open. <button onClick={() => location.reload()}>Reload</button></p>
            ) : (
              <p className="hint">Loading your songs…</p>
            )}
          </div>
        ) : infoSong ? (
          <SongInfo key={infoSong.id} song={infoSong} library={songs} onChange={save} onClose={() => setInfoId(null)} />
        ) : tab === 'library' && showDupes ? (
          <DuplicatesView
            songs={songs}
            dismissed={settings.dismissedDupes ?? []}
            onDismiss={(k) => set('dismissedDupes', [...(settings.dismissedDupes ?? []), k])}
            onOpen={open}
            onDelete={remove}
            onBack={() => setShowDupes(false)}
          />
        ) : tab === 'library' && libView === 'catalog' ? (
          <>
            <LibrarySwitch view={libView} onView={setLibView} />
            <Catalog mine={songs} naming={settings.naming} onAdd={addFromCatalog} onOpen={open} onToggleFavorite={toggleFavorite} />
          </>
        ) : tab === 'library' && libView === 'setlists' ? (
          <>
            <LibrarySwitch view={libView} onView={setLibView} />
            <Setlists songs={songs} setlists={setlists} onChange={saveSetlist} onDelete={removeSetlist} onPlay={playSetlist} />
          </>
        ) : tab === 'library' ? (
          <>
          <LibrarySwitch view={libView} onView={setLibView} />
          <Library
            songs={songs}
            onAddToSetlist={setAddingSong}
            onToggleFavorite={toggleFavorite}
            onOpen={open}
            onAdd={() => { setPrefill(undefined); setTab('import'); }}
            onDemo={addDemo}
            onInfo={setInfoId}
            groupBy={settings.groupBy}
            onGroupBy={(g) => set('groupBy', g)}
            onDelete={remove}
            onCheckDuplicates={() => setShowDupes(true)}
          />
          </>
        ) : tab === 'import' ? (
          <Importer
            lastBook={settings.book}
            key={prefill ? prefill.title : 'blank'}
            incoming={prefill ? undefined : incoming ?? undefined}
            proxy={settings.proxy}
            onProxy={(v) => set('proxy', v)}
            prefill={prefill}
            onSaveMany={async (rs) => {
              const saved = await addChecked(rs.map((r) => newSong({ title: r.title, artist: r.artist, book: r.book, number: r.number, lines: r.lines })));
              const book = rs.find((r) => r.book !== undefined)?.book;
              if (saved.length && book !== undefined && book !== settings.book) set('book', book);
              if (saved.length && rs.some((r) => r.naming === 'solfege')) set('naming', 'solfege');
              setTab('library');
            }}
            onSave={async (r) => {
              const [s] = await addChecked([newSong({ title: r.title, artist: r.artist, sourceUrl: r.sourceUrl, lines: r.lines })]);
              if (!s) return;
              if (r.naming === 'solfege') set('naming', 'solfege');
              open(s.id);
            }}
          />
        ) : tab === 'chords' ? (
          <ChordsView
            key={chordFocus ?? 'none'}
            focus={chordFocus}
            instrumentId={settings.chordInstrument}
            onInstrument={(id) => set('chordInstrument', id)}
          />
        ) : tab === 'tuner' ? (
          <Tuner tuningId={settings.tuning} onTuning={(id) => set('tuning', id)} />
        ) : current ? (
          <SongView
            key={playing ? `${current.id}:${playing.index}` : current.id}
            onAddToSetlist={() => setAddingSong(current.id)}
            onToggleFavorite={() => toggleFavorite(current.id)}
            setlist={playing && playList ? {
              name: playList.name,
              index: playing.index,
              total: playList.songIds.length,
              nextTitle: (() => { const n = nextIndex(playList.songIds.length, playing.index); return n === null ? undefined : songs.find((x) => x.id === playList.songIds[n])?.title; })(),
              hasPrev: prevIndex(playList.songIds.length, playing.index) !== null,
              onPrev: () => { const n = prevIndex(playList.songIds.length, playing.index); if (n !== null) playSetlist(playList.id, n); },
              onNext: () => { const n = nextIndex(playList.songIds.length, playing.index); if (n !== null) playSetlist(playList.id, n); },
              onExit: () => setPlaying(null),
            } : undefined}
            song={current}
            library={songs}
            align={settings.align}
            speed={settings.speed}
            startDelay={settings.startDelay}
            fontSize={settings.fontSize}
            naming={settings.naming}
            onNaming={(n) => set('naming', n)}
            strumClick={settings.strumClick}
            onStrumClick={(v) => set('strumClick', v)}
            chordInstrument={settings.chordInstrument}
            onChordInstrument={(id) => set('chordInstrument', id)}
            onShowChord={(name) => { setChordFocus(name); setTab('chords'); }}
            onChange={save}
            onInfo={() => setInfoId(current.id)}
            onAlign={(a) => set('align', a)}
            onSpeed={(n) => set('speed', n)}
            onStartDelay={(n) => set('startDelay', n)}
            onFontSize={(n) => set('fontSize', n)}
            onOpen={open}
            onFindSong={(title, artist) => { setPrefill({ title, artist }); setTab('import'); }}
          />
        ) : null}
      </main>
      {addingSong && (() => {
        const target = songs.find((x) => x.id === addingSong);
        return target ? (
          <SetlistChooser
            title={target.title}
            setlists={setlists}
            onChoose={(id) => { const l = setlists.find((x) => x.id === id); if (l) addToSetlist(target.id, l); }}
            onCreate={(name) => addToSetlist(target.id, newSetlist(name))}
            onClose={() => setAddingSong(null)}
          />
        ) : null;
      })()}
      {toast && <div className="sl-toast" role="status">{toast}</div>}
      {asking && (
        <DuplicateDialog
          incoming={asking.song}
          existing={asking.match.song}
          score={asking.match.score}
          progress={asking.progress}
          onChoose={asking.resolve}
        />
      )}
    </div>
  );
}

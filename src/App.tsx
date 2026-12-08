import { useEffect, useState } from 'react';
import { db, requestPersistence } from './lib/db';
import { Song, newSong } from './lib/song';
import type { AlignMode } from './lib/nudge';
import { parseChart } from './lib/parse/chart';
import { DEMO_ARTIST, DEMO_CHART, DEMO_TITLE } from './lib/demo';
import { Library } from './components/Library';
import { Importer } from './components/Importer';
import { SongView } from './components/SongView';
import { Tuner } from './components/Tuner';
import { ChordsView } from './components/ChordsView';
import type { ChordNaming } from './lib/theory/chord';
import { Handoff, readHandoff } from './lib/handoff';

type Tab = 'library' | 'import' | 'song' | 'chords' | 'tuner';

interface Settings { align: AlignMode; speed: number; startDelay: number; fontSize: number; proxy: string; tuning: string; chordInstrument: string; naming: ChordNaming; strumClick: boolean }
const DEFAULTS: Settings = { align: 'char', speed: 30, startDelay: 5, fontSize: 16, proxy: '', tuning: 'standard', chordInstrument: 'guitar', naming: 'letters', strumClick: false };

export function App() {
  // A song sent by the page button or the share sheet arrives in the address.
  const [incoming] = useState<Handoff | null>(() => readHandoff(location));
  const [tab, setTab] = useState<Tab>(incoming ? 'import' : 'library');
  const [songs, setSongs] = useState<Song[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [prefill, setPrefill] = useState<{ title: string; artist: string } | undefined>();
  const [ready, setReady] = useState(false);
  const [chordFocus, setChordFocus] = useState<string | undefined>();

  useEffect(() => {
    if (incoming) history.replaceState(null, '', location.pathname);
    requestPersistence();
    Promise.all([db.allSongs(), db.getSetting<Settings>('settings')]).then(([all, s]) => {
      setSongs(all);
      if (s) setSettings({ ...DEFAULTS, ...s });
      setReady(true);
    });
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

  const open = (id: string) => { setCurrentId(id); setTab('song'); };

  const addDemo = () => {
    const parsed = parseChart(DEMO_CHART);
    const s = newSong({ title: DEMO_TITLE, artist: DEMO_ARTIST, lines: parsed.lines });
    save(s);
    open(s.id);
  };

  const current = songs.find((s) => s.id === currentId);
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
          <button key={t.id} className={tab === t.id ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
            <span className="ti" aria-hidden="true">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>
      <main>
        {!ready ? null : tab === 'library' ? (
          <Library
            songs={songs}
            onOpen={open}
            onAdd={() => { setPrefill(undefined); setTab('import'); }}
            onDemo={addDemo}
            onDelete={(id) => {
              db.deleteSong(id);
              setSongs((all) => all.filter((s) => s.id !== id));
              if (id === currentId) setCurrentId(null);
            }}
          />
        ) : tab === 'import' ? (
          <Importer
            key={prefill ? prefill.title : 'blank'}
            incoming={prefill ? undefined : incoming ?? undefined}
            proxy={settings.proxy}
            onProxy={(v) => set('proxy', v)}
            prefill={prefill}
            onSaveMany={(rs) => {
              rs.forEach((r) => save(newSong({ title: r.title, artist: r.artist, lines: r.lines })));
              if (rs.some((r) => r.naming === 'solfege')) set('naming', 'solfege');
              setTab('library');
            }}
            onSave={(r) => {
              const s = newSong({ title: r.title, artist: r.artist, sourceUrl: r.sourceUrl, lines: r.lines });
              save(s);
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
            key={current.id}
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
            onAlign={(a) => set('align', a)}
            onSpeed={(n) => set('speed', n)}
            onStartDelay={(n) => set('startDelay', n)}
            onFontSize={(n) => set('fontSize', n)}
            onOpen={open}
            onFindSong={(title, artist) => { setPrefill({ title, artist }); setTab('import'); }}
          />
        ) : null}
      </main>
    </div>
  );
}

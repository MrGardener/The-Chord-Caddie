import { ReactNode, useEffect, useMemo, useState } from 'react';
import type { Song, SongView } from '../lib/song';
import { viewSong } from '../lib/song';
import { profile, rank } from '../lib/match';
import { CATALOG, searchUrl } from '../lib/catalog';

interface Props {
  song: Song;
  view: SongView;
  library: Song[];
  onOpen: (id: string) => void;
  onFindSong: (title: string, artist: string) => void;
  children: ReactNode;
}

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

export function SidePanel({ song, view, library, onOpen, onFindSong, children }: Props) {
  const online = useOnline();
  const current = useMemo(() => profile(view.names.flat()), [view]);

  const offline = useMemo(
    () => rank(current, library.filter((s) => s.id !== song.id).map((s) => ({ item: s, profile: profile(viewSong(s).names.flat()) }))).slice(0, 8),
    [current, library, song.id],
  );

  const discover = useMemo(() => {
    const saved = new Set(library.map((s) => s.title.toLowerCase()));
    return rank(current, CATALOG.filter((c) => !saved.has(c.title.toLowerCase())).map((c) => ({ item: c, profile: profile(c.chords) })), 0.25).slice(0, 8);
  }, [current, library]);

  return (
    <aside className="side">
      <details open>
        <summary>Chords in this song</summary>
        {children}
      </details>

      <details open>
        <summary>Songs you can already play</summary>
        {offline.length === 0 ? (
          <p className="hint">No saved songs share these chords yet.</p>
        ) : (
          <ul className="matches">
            {offline.map((m) => (
              <li key={m.item.id}>
                <button className="link" onClick={() => onOpen(m.item.id)}>{m.item.title}</button>
                <small>{m.reasons.join(' · ')}</small>
              </li>
            ))}
          </ul>
        )}
      </details>

      <details open className="discover">
        <summary>Find more songs</summary>
        {!online ? (
          <p className="hint">You're offline. Connect to find more songs, then save them to play offline.</p>
        ) : (
          <ul className="matches">
            {discover.map((m) => (
              <li key={m.item.title}>
                <span>{m.item.title} <small>· {m.item.artist}</small></span>
                <small>{m.reasons.join(' · ')}{m.newChords.length ? ` · new: ${m.newChords.join(' ')}` : ''}</small>
                <span className="row">
                  <a href={searchUrl(m.item)} target="_blank" rel="noopener noreferrer">Search chart</a>
                  <button className="link" onClick={() => onFindSong(m.item.title, m.item.artist)}>Import…</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </details>
    </aside>
  );
}

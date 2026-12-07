import { useMemo, useState } from 'react';
import type { Song } from '../lib/song';
import { viewSong } from '../lib/song';
import { keyName } from '../lib/theory/key';

interface Props {
  songs: Song[];
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onAdd: () => void;
  onDemo: () => void;
}

export function Library({ songs, onOpen, onDelete, onAdd, onDemo }: Props) {
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return songs
      .filter((s) => !needle || `${s.title} ${s.artist}`.toLowerCase().includes(needle))
      .sort((a, b) => a.title.localeCompare(b.title))
      .map((s) => ({ s, v: viewSong(s) }));
  }, [songs, q]);

  if (songs.length === 0) {
    return (
      <section className="library empty">
        <h2>Your songs</h2>
        <p>No songs saved yet. Everything you save works without internet.</p>
        <button className="primary big" onClick={onAdd}>Add a song</button>
        <button onClick={onDemo}>Try the practice song</button>
      </section>
    );
  }

  return (
    <section className="library">
      <div className="row">
        <input type="search" placeholder="Search your songs" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search songs" />
        <button className="primary" onClick={onAdd}>Add</button>
      </div>
      <ul className="song-list">
        {rows.map(({ s, v }) => (
          <li key={s.id}>
            <button className="song-item" onClick={() => onOpen(s.id)}>
              <span className="t">{s.title}</span>
              <span className="a">{s.artist}</span>
              <span className="c">{keyName(v.key)} · {v.used.slice(0, 6).join(' ')}{v.used.length > 6 ? ' …' : ''}</span>
            </button>
            <button
              className="icon danger"
              aria-label={`Delete ${s.title}`}
              onClick={() => confirm(`Delete "${s.title}"?`) && onDelete(s.id)}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

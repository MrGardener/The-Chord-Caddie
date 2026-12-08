import { useMemo, useState } from 'react';
import type { Song } from '../lib/song';
import { viewSong } from '../lib/song';
import { keyName } from '../lib/theory/key';
import { GROUP_LABELS, GroupBy, Hit, allLabels, bookText, groupSongs, hasLabel, searchSongs } from '../lib/library';
import './info.css';
import './library.css';

interface Props {
  songs: Song[];
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onAdd: () => void;
  onDemo: () => void;
  /** Open the "About this song" screen. */
  onInfo?: (id: string) => void;
  groupBy?: GroupBy;
  onGroupBy?: (g: GroupBy) => void;
  /** When given, a "Check for duplicates" entry shows in the header menu. */
  onCheckDuplicates?: () => void;
  /** When given, each song gets an "Add to setlist" button. */
  onAddToSetlist?: (id: string) => void;
  /** When given, each song gets a star and the list gets a Favorites filter. */
  onToggleFavorite?: (id: string) => void;
}

export function Library({ songs, onOpen, onDelete, onAdd, onDemo, onInfo, groupBy = 'az', onGroupBy, onCheckDuplicates, onAddToSetlist, onToggleFavorite }: Props) {
  const [q, setQ] = useState('');
  const [label, setLabel] = useState<string | null>(null);
  const [favOnly, setFavOnly] = useState(false);
  const [menu, setMenu] = useState(false);
  const [localGroup, setLocalGroup] = useState<GroupBy>(groupBy);
  const group = onGroupBy ? groupBy : localGroup;

  const labels = useMemo(() => allLabels(songs), [songs]);
  // A label that no song uses any more clears itself.
  const activeLabel = label && labels.some((l) => l.toLowerCase() === label.toLowerCase()) ? label : null;
  const pool = useMemo(
    () => songs.filter((s) => (!favOnly || s.favorite) && (!activeLabel || hasLabel(s, activeLabel))),
    [songs, activeLabel, favOnly],
  );
  const searching = q.trim().length > 0;
  const hits = useMemo(() => (searching ? searchSongs(pool, q) : []), [pool, q, searching]);
  const groups = useMemo(() => (searching ? [] : groupSongs(pool, group)), [pool, group, searching]);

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

  const item = (s: Song, hit?: Hit) => {
    const v = viewSong(s);
    const book = bookText(s);
    return (
      <li key={s.id}>
        <button className="song-item" onClick={() => onOpen(s.id)}>
          <span className="t">{s.title}</span>
          {(s.artist || book) && <span className="a">{[s.artist, book].filter(Boolean).join(' · ')}</span>}
          {s.tags && s.tags.length > 0 && (
            <span className="tags">{s.tags.map((t) => <span key={t} className="tag">{t}</span>)}</span>
          )}
          <span className="c">{keyName(v.key)} · {v.used.slice(0, 6).join(' ')}{v.used.length > 6 ? ' …' : ''}</span>
          {hit?.snippet && (
            <span className="why">{hit.snippet.before}<mark>{hit.snippet.match}</mark>{hit.snippet.after}</span>
          )}
          {hit && !hit.snippet && hit.via.some((x) => x.startsWith('Chord') || x.startsWith('Songbook number')) && (
            <span className="why">{hit.via.filter((x) => x.startsWith('Chord') || x.startsWith('Songbook number')).join(' · ')}</span>
          )}
        </button>
        {onInfo && (
          <button className="icon" aria-label={`Info for ${s.title}`} title="Song info" onClick={() => onInfo(s.id)}>ⓘ</button>
        )}
        {onToggleFavorite && (
          <button
            className={`icon star ${s.favorite ? 'on' : ''}`}
            aria-pressed={!!s.favorite}
            aria-label={s.favorite ? 'Remove from favorites' : 'Add to favorites'}
            title={`${s.favorite ? 'Remove from favorites' : 'Add to favorites'}: ${s.title}`}
            onClick={() => onToggleFavorite(s.id)}
          >
            {s.favorite ? '★' : '☆'}
          </button>
        )}
        {onAddToSetlist && (
          <button className="icon" aria-label={`Add ${s.title} to a setlist`} title="Add to setlist" onClick={() => onAddToSetlist(s.id)}>☰+</button>
        )}
        <button
          className="icon danger"
          aria-label={`Delete ${s.title}`}
          onClick={() => confirm(`Delete "${s.title}"?`) && onDelete(s.id)}
        >
          ✕
        </button>
      </li>
    );
  };

  return (
    <section className="library">
      <div className="library-tools">
        <div className="row">
          <input type="search" placeholder="Search title, words, label, chord…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search songs" />
          <button className="primary" onClick={onAdd}>Add</button>
          {onCheckDuplicates && (
            <div className="library-menu">
              <button className="icon" aria-label="More" aria-expanded={menu} onClick={() => setMenu(!menu)}>⋯</button>
              {menu && (
                <div className="library-menu-list" role="menu">
                  <button role="menuitem" onClick={() => { setMenu(false); onCheckDuplicates(); }}>Check for duplicates</button>
                </div>
              )}
            </div>
          )}
        </div>
        {!searching && (
          <label className="row">
            <span>Group by</span>
            <select
              aria-label="Group songs by"
              value={group}
              onChange={(e) => (onGroupBy ? onGroupBy(e.target.value as GroupBy) : setLocalGroup(e.target.value as GroupBy))}
            >
              {GROUP_LABELS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
            </select>
          </label>
        )}
        {(labels.length > 0 || onToggleFavorite) && (
          <div className="library-filters" role="group" aria-label="Filter by label">
            {onToggleFavorite && (
              <button type="button" className="chip" aria-pressed={favOnly} onClick={() => setFavOnly(!favOnly)}>★ Favorites</button>
            )}
            {labels.map((l) => (
              <button
                key={l}
                type="button"
                className="chip"
                aria-pressed={activeLabel?.toLowerCase() === l.toLowerCase()}
                onClick={() => setLabel(activeLabel?.toLowerCase() === l.toLowerCase() ? null : l)}
              >
                {l}
              </button>
            ))}
          </div>
        )}
      </div>

      {searching ? (
        hits.length ? (
          <ul className="song-list">{hits.map((h) => item(h.song, h))}</ul>
        ) : (
          <p className="library-none">No songs match "{q.trim()}".</p>
        )
      ) : groups.length ? (
        groups.map((g) => (
          <div key={g.id || g.title} className="library-groupbox">
            <h3 className="library-group">{g.title}</h3>
            <ul className="song-list">{g.songs.map((s) => item(s))}</ul>
          </div>
        ))
      ) : (
        <p className="library-none">{favOnly && !activeLabel ? 'No favorites yet. Tap the star on a song to add it here.' : 'No songs with this label.'}</p>
      )}
    </section>
  );
}

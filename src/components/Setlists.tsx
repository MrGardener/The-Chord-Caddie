import { useMemo, useState } from 'react';
import type { Song } from '../lib/song';
import { searchSongs } from '../lib/library';
import { Setlist, addSongs, duplicateSetlist, moveDown, moveUp, newSetlist, removeAt, sortSetlists } from '../lib/setlist';
import './setlists.css';

export type LibraryView = 'songs' | 'setlists' | 'catalog';
const VIEW_LABELS: Record<LibraryView, string> = { songs: 'Songs', setlists: 'Setlists', catalog: 'Catalog' };

/** The "Songs | Setlists | Catalog" switch at the top of the Songs tab. */
export function LibrarySwitch({ view, onView }: { view: LibraryView; onView: (v: LibraryView) => void }) {
  return (
    <div className="seg view-switch" role="radiogroup" aria-label="Show">
      {(['songs', 'setlists', 'catalog'] as const).map((v) => (
        <button key={v} role="radio" aria-checked={view === v} className={view === v ? 'on' : ''} onClick={() => onView(v)}>
          {VIEW_LABELS[v]}
        </button>
      ))}
    </div>
  );
}

const songsText = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`;

function dateText(d?: string) {
  if (!d) return '';
  const t = new Date(`${d}T12:00:00`);
  return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

/** A small dialog to choose a setlist for a song, or start a new one. */
export function SetlistChooser({ title, setlists, onChoose, onCreate, onClose }: {
  title: string;
  setlists: Setlist[];
  onChoose: (id: string) => void;
  onCreate: (name: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  return (
    <div className="sl-backdrop" role="dialog" aria-modal="true" aria-label="Add to setlist">
      <div className="sl-dialog">
        <h3>Add "{title}" to a setlist</h3>
        {setlists.length > 0 && (
          <ul className="sl-choices">
            {sortSetlists(setlists).map((l) => (
              <li key={l.id}>
                <button onClick={() => onChoose(l.id)}>
                  <span className="t">{l.name}</span>
                  <span className="a">{[dateText(l.date), songsText(l.songIds.length)].filter(Boolean).join(' · ')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <form className="row" onSubmit={(e) => { e.preventDefault(); onCreate(name.trim() || 'New setlist'); }}>
          <input aria-label="New setlist name" placeholder="New setlist name" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="primary" type="submit">Create</button>
        </form>
        <button onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

function SongPicker({ songs, onAdd, onClose }: { songs: Song[]; onAdd: (ids: string[]) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const shown = useMemo(() => {
    if (q.trim()) return searchSongs(songs, q).map((h) => h.song);
    return [...songs].sort((a, b) => a.title.localeCompare(b.title));
  }, [songs, q]);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <div className="sl-picker">
      <input type="search" placeholder="Search title, words, label, chord…" aria-label="Search songs to add" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="sl-pick-list">
        {shown.map((s) => (
          <li key={s.id}>
            <label>
              <input type="checkbox" checked={picked.includes(s.id)} onChange={() => toggle(s.id)} />
              <span className="t">{s.title}</span>
              {s.artist && <span className="a">{s.artist}</span>}
            </label>
          </li>
        ))}
        {shown.length === 0 && <li className="library-none">No songs match.</li>}
      </ul>
      <div className="row">
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={picked.length === 0} onClick={() => onAdd(picked)}>
          {picked.length ? `Add ${songsText(picked.length)}` : 'Add songs'}
        </button>
      </div>
    </div>
  );
}

function Editor({ list, songs, onChange, onDelete, onDuplicate, onPlay, onBack }: {
  list: Setlist;
  songs: Song[];
  onChange: (l: Setlist) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onPlay: (index: number) => void;
  onBack: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const byId = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);
  const edit = (patch: Partial<Setlist>) => onChange({ ...list, ...patch, updatedAt: Date.now() });
  const last = list.songIds.length - 1;

  return (
    <section className="setlist-editor">
      <div className="row">
        <button onClick={onBack}>‹ Setlists</button>
        <button onClick={onDuplicate}>Duplicate</button>
        <button className="danger" onClick={() => confirm(`Delete the setlist "${list.name}"? Your songs stay saved.`) && onDelete()}>Delete</button>
      </div>
      <label className="sl-field">Name
        <input aria-label="Setlist name" value={list.name} onChange={(e) => edit({ name: e.target.value })} />
      </label>
      <label className="sl-field">Date (optional)
        <input type="date" aria-label="Setlist date" value={list.date ?? ''} onChange={(e) => edit({ date: e.target.value || undefined })} />
      </label>
      <label className="sl-field">Note (optional)
        <textarea aria-label="Setlist note" rows={2} value={list.note ?? ''} onChange={(e) => edit({ note: e.target.value || undefined })} />
      </label>

      {adding ? (
        <SongPicker songs={songs} onClose={() => setAdding(false)} onAdd={(ids) => { onChange(addSongs(list, ids)); setAdding(false); }} />
      ) : (
        <>
          <div className="row">
            <button className="primary big" disabled={list.songIds.length === 0} onClick={() => onPlay(0)}>▶ Play from the start</button>
            <button className="big" onClick={() => setAdding(true)}>Add songs</button>
          </div>
          {list.songIds.length === 0 ? (
            <p className="library-none">No songs yet. Tap "Add songs" to pick some.</p>
          ) : (
            <ol className="sl-songs" aria-label="Songs in this setlist">
              {list.songIds.map((id, i) => {
                const s = byId.get(id);
                return (
                  <li key={`${i}-${id}`}>
                    <button className="song-item" disabled={!s} onClick={() => onPlay(i)}>
                      <span className="t">{i + 1}. {s?.title ?? 'Song deleted'}</span>
                      {s?.artist && <span className="a">{s.artist}</span>}
                    </button>
                    <button className="icon" aria-label={`Move ${s?.title ?? 'song'} up`} disabled={i === 0} onClick={() => onChange(moveUp(list, i))}>▲</button>
                    <button className="icon" aria-label={`Move ${s?.title ?? 'song'} down`} disabled={i === last} onClick={() => onChange(moveDown(list, i))}>▼</button>
                    <button className="icon danger" aria-label={`Remove ${s?.title ?? 'song'} from setlist`} onClick={() => onChange(removeAt(list, i))}>×</button>
                  </li>
                );
              })}
            </ol>
          )}
        </>
      )}
    </section>
  );
}

interface Props {
  songs: Song[];
  setlists: Setlist[];
  onChange: (l: Setlist) => void;
  onDelete: (id: string) => void;
  /** Start playing a setlist from the song at `index`. */
  onPlay: (setlistId: string, index: number) => void;
}

export function Setlists({ songs, setlists, onChange, onDelete, onPlay }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = setlists.find((l) => l.id === openId);

  if (open) {
    return (
      <Editor
        list={open}
        songs={songs}
        onChange={onChange}
        onBack={() => setOpenId(null)}
        onDelete={() => { onDelete(open.id); setOpenId(null); }}
        onDuplicate={() => { const c = duplicateSetlist(open); onChange(c); setOpenId(c.id); }}
        onPlay={(i) => onPlay(open.id, i)}
      />
    );
  }

  return (
    <section className="setlists">
      <div className="row">
        <button className="primary big" onClick={() => { const l = newSetlist(); onChange(l); setOpenId(l.id); }}>New setlist</button>
      </div>
      {setlists.length === 0 ? (
        <p className="library-none">No setlists yet. A setlist is a list of songs played one after another, like for Sunday's service or a practice.</p>
      ) : (
        <ul className="song-list">
          {sortSetlists(setlists).map((l) => (
            <li key={l.id}>
              <button className="song-item" onClick={() => setOpenId(l.id)}>
                <span className="t">{l.name}</span>
                <span className="a">{[dateText(l.date), songsText(l.songIds.length)].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

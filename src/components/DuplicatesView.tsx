import { useMemo } from 'react';
import type { Song } from '../lib/song';
import { duplicatePairs, pairKey } from '../lib/dupes';
import { SongPreview } from './DuplicateDialog';
import './dupes.css';

interface Props {
  songs: Song[];
  dismissed: string[];
  onDismiss: (key: string) => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onBack: () => void;
}

export function DuplicatesView({ songs, dismissed, onDismiss, onOpen, onDelete, onBack }: Props) {
  const pairs = useMemo(() => {
    const skip = new Set(dismissed);
    return duplicatePairs(songs).filter((p) => !skip.has(pairKey(p.a.id, p.b.id)));
  }, [songs, dismissed]);

  const remove = (s: Song) => confirm(`Delete "${s.title}"?`) && onDelete(s.id);

  return (
    <section className="dupe-view">
      <header>
        <button onClick={onBack}>← Back</button>
        <h2>Duplicate songs</h2>
      </header>
      {pairs.length === 0 ? (
        <p>No duplicates found. Songs that are 80% or more alike show up here.</p>
      ) : (
        pairs.map((p) => (
          <div className="dupe-pair" key={pairKey(p.a.id, p.b.id)}>
            <p><span className="dupe-pct">{Math.round(p.score * 100)}% alike</span></p>
            <div className="dupe-compare">
              <SongPreview song={p.a} tag="Song 1" />
              <SongPreview song={p.b} tag="Song 2" />
              <button onClick={() => onOpen(p.a.id)}>Open</button>
              <button onClick={() => onOpen(p.b.id)}>Open</button>
              <button className="danger" onClick={() => remove(p.a)}>Delete</button>
              <button className="danger" onClick={() => remove(p.b)}>Delete</button>
            </div>
            <div className="dupe-pair-actions">
              <button onClick={() => onDismiss(pairKey(p.a.id, p.b.id))}>Not a duplicate</button>
            </div>
          </div>
        ))
      )}
    </section>
  );
}

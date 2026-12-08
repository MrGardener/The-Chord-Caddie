import type { Song } from '../lib/song';
import { previewLines } from '../lib/dupeMerge';
import './dupes.css';

export type DuplicateChoice = 'keep' | 'replace' | 'skip';

interface Props {
  incoming: Song;
  existing: Song;
  score: number;
  /** "2 of 5" when a batch is being checked. */
  progress?: string;
  onChoose: (c: DuplicateChoice) => void;
}

export function SongPreview({ song, tag }: { song: Song; tag: string }) {
  const lines = previewLines(song);
  return (
    <div className="dupe-side">
      <span className="tag">{tag}</span>
      <span className="name">{song.title}</span>
      {song.artist && <span className="by">{song.artist}</span>}
      <ol>{lines.map((l, i) => <li key={i}>{l}</li>)}</ol>
    </div>
  );
}

export function DuplicateDialog({ incoming, existing, score, progress, onChoose }: Props) {
  const pct = Math.round(score * 100);
  return (
    <div className="dupe-overlay" role="presentation">
      <div className="dupe-dialog" role="dialog" aria-modal="true" aria-labelledby="dupe-h">
        <h2 id="dupe-h">This looks like a song you already have</h2>
        <p>
          <span className="dupe-pct">{pct}% alike</span>
          {progress ? ` · ${progress}` : ''}
        </p>
        <div className="dupe-compare">
          <SongPreview song={existing} tag="Saved" />
          <SongPreview song={incoming} tag="New" />
        </div>
        <div className="dupe-actions">
          <button className="primary" onClick={() => onChoose('skip')}>Don't add</button>
          <button onClick={() => onChoose('replace')}>Replace the old one</button>
          <button onClick={() => onChoose('keep')}>Keep both</button>
        </div>
        <p className="muted">Replacing keeps your key, strumming and setlists for the old song and uses the new words and chords.</p>
      </div>
    </div>
  );
}

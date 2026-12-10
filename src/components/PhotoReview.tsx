import { useMemo, useState } from 'react';
import { importText, type ImportResult } from '../lib/parse/importer';
import { allChordNames } from '../lib/parse/chart';
import { gapMessage, type ChordCheck, type FoundSong, type NumberGap } from '../lib/ocr/split';

export type PhotoResult = ImportResult & { title: string; artist: string; book: string; number?: number };

interface Card {
  id: number; on: boolean; title: string; artist: string; text: string;
  number?: number; page?: number; lastPage?: number; checks?: ChordCheck[];
}

/** A song found by the reader; whole-songbook scans also say which pages it sits on. */
export type ReviewSong = FoundSong & { page?: number; lastPage?: number };

interface Props {
  songs: ReviewSong[];
  book: string;
  onBook: (book: string) => void;
  onSaveMany: (results: PhotoResult[]) => void;
  /** Holes in the songbook numbering, shown as hints. */
  gaps?: NumberGap[];
  /** Leave the cards and go back to scanning pages. */
  onBack?: () => void;
}

function readCard(text: string): { result?: ImportResult; error?: string } {
  try { return { result: importText(text) }; } catch (e) { return { error: (e as Error).message }; }
}

/** Chords the reader had to guess at, as long as they are still in the chart text. */
function ChordChecks({ checks, text }: { checks?: ChordCheck[]; text: string }) {
  const left = (checks ?? []).filter((k) => text.includes(k.chord));
  if (!left.length) return null;
  return (
    <p className="photo-check-chords" role="note">
      Check these chords: {left.map((k) => `${k.chord} (read as ${k.read})`).join(', ')}
    </p>
  );
}

const pageLabel = (c: Card) =>
  c.page === undefined ? '' : c.lastPage !== undefined && c.lastPage !== c.page ? `Pages ${c.page}–${c.lastPage}` : `Page ${c.page}`;

/** Review cards for songs read from photos: fix titles and chords, join pieces, then save. */
export function PhotoReview({ songs, book, onBook, onSaveMany, gaps = [], onBack }: Props) {
  const [cards, setCards] = useState<Card[]>(() =>
    songs.map((s, i) => ({ id: i, on: true, title: s.title, artist: '', text: s.text, number: s.number, page: s.page, lastPage: s.lastPage, checks: s.checks })),
  );

  const change = (id: number, patch: Partial<Card>) => setCards((all) => all.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  const join = (id: number) =>
    setCards((all) => {
      const i = all.findIndex((c) => c.id === id);
      if (i < 1) return all;
      const above = all[i - 1], here = all[i];
      const pages = [above.page, above.lastPage, here.page, here.lastPage].filter((n): n is number => n !== undefined);
      const merged: Card = {
        ...above,
        text: (above.text + '\n' + here.text).trim(),
        checks: [...(above.checks ?? []), ...(here.checks ?? [])],
        ...(pages.length ? { page: Math.min(...pages), lastPage: Math.max(...pages) } : {}),
      };
      return [...all.slice(0, i - 1), merged, ...all.slice(i + 1)];
    });

  const parsed = useMemo(() => cards.map((c) => (c.on ? readCard(c.text) : {})), [cards]);
  const saveable = cards.filter((c, i) => c.on && parsed[i].result);

  function save() {
    const out: PhotoResult[] = [];
    cards.forEach((c, i) => {
      const r = parsed[i].result;
      if (c.on && r) out.push({ ...r, title: c.title.trim() || 'Untitled song', artist: c.artist.trim(), book: book.trim(), number: c.number });
    });
    if (out.length) onSaveMany(out);
  }

  return (
    <div className="photo-results">
      <label className="photo-book">
        Songbook
        <input aria-label="Songbook" placeholder="For example Himnario" value={book} onChange={(e) => onBook(e.target.value)} />
      </label>
      <p><strong>Found {cards.length} {cards.length === 1 ? 'song' : 'songs'}</strong>. Check the titles and chords, fix anything that looks wrong, then save.</p>
      {gaps.map((g) => (
        <p key={g.from} className="photo-gap" role="note">{gapMessage(g)}</p>
      ))}
      {onBack && <button className="link" onClick={onBack}>Back to the pages</button>}
      {cards.map((c, i) => {
        const p = parsed[i];
        const chords = p.result ? new Set(allChordNames(p.result.lines)).size : 0;
        const lines = p.result ? p.result.lines.filter((l) => l.kind === 'lyric').length : 0;
        const where = pageLabel(c);
        return (
          <div key={c.id} className={'photo-card' + (c.on ? '' : ' off')}>
            {(where || c.number !== undefined) && (
              <p className="photo-where">{[c.number !== undefined ? `Song ${c.number}` : '', where].filter(Boolean).join(' · ')}</p>
            )}
            <label className="photo-check">
              <input type="checkbox" checked={c.on} onChange={(e) => change(c.id, { on: e.target.checked })} />
              Save this song
            </label>
            <div className="row">
              <input aria-label={`Title of song ${i + 1}`} placeholder="Title" value={c.title} onChange={(e) => change(c.id, { title: e.target.value })} />
              <input aria-label={`Artist of song ${i + 1}`} placeholder="Artist" value={c.artist} onChange={(e) => change(c.id, { artist: e.target.value })} />
            </div>
            <textarea aria-label={`Chart of song ${i + 1}`} rows={8} spellCheck={false} value={c.text} onChange={(e) => change(c.id, { text: e.target.value })} />
            {c.on && <ChordChecks checks={c.checks} text={c.text} />}
            {c.on && (
              <p className={p.error ? 'error' : 'hint'}>
                {p.error ? 'No chords found in this one. Add chords above the words, or untick it.' : `${lines} lines, ${chords} different chords`}
              </p>
            )}
            {i > 0 && <button className="link" onClick={() => join(c.id)}>Join with the song above</button>}
          </div>
        );
      })}
      <button className="primary big" disabled={!saveable.length} onClick={save}>
        Save {saveable.length} {saveable.length === 1 ? 'song' : 'songs'}
      </button>
    </div>
  );
}

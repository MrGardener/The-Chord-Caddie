import { useMemo, useRef, useState } from 'react';
import { importText, type ImportResult } from '../lib/parse/importer';
import { allChordNames } from '../lib/parse/chart';
import type { ChordCheck } from '../lib/ocr/split';
import './photo.css';

export type PhotoResult = ImportResult & { title: string; artist: string; book: string; number?: number };

interface Card { id: number; on: boolean; title: string; artist: string; text: string; number?: number; checks?: ChordCheck[] }

interface Props {
  onSaveMany: (results: PhotoResult[]) => void;
  /** Songbook name used last time. */
  lastBook?: string;
  /** For tests: swap the real reader. */
  read?: typeof import('../lib/ocr/reader').readPhotos;
}

const SIZE_NOTE = 'The first time, the photo reader downloads once (about 6 MB). After that it works without internet.';
const FAIL = "Couldn't read this photo. Try a sharper, well-lit photo, straight above the page.";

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

export function PhotoImport({ onSaveMany, read, lastBook = '' }: Props) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cards, setCards] = useState<Card[] | null>(null);
  const [book, setBook] = useState(lastBook);

  async function start(list: FileList | null) {
    const files = list ? [...list] : [];
    if (!files.length) return;
    setError(''); setCards(null); setBusy(true);
    setStatus('Getting the photo reader ready…');
    try {
      const reader = read ?? (await import('../lib/ocr/reader')).readPhotos;
      const songs = await reader(files, (p) =>
        setStatus(p.starting ? 'Getting the photo reader ready…' : `Reading photo ${p.photo} of ${p.total}… ${p.percent}%`),
      );
      if (!songs.length) throw new Error('none');
      setCards(songs.map((s, i) => ({ id: i, on: true, title: s.title, artist: '', text: s.text, number: s.number, checks: s.checks })));
    } catch {
      setError(FAIL);
    } finally {
      setBusy(false);
      setStatus('');
      if (camera.current) camera.current.value = '';
      if (gallery.current) gallery.current.value = '';
    }
  }

  const change = (id: number, patch: Partial<Card>) => setCards((all) => all && all.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  const join = (id: number) =>
    setCards((all) => {
      if (!all) return all;
      const i = all.findIndex((c) => c.id === id);
      if (i < 1) return all;
      const merged = { ...all[i - 1], text: (all[i - 1].text + '\n' + all[i].text).trim(), checks: [...(all[i - 1].checks ?? []), ...(all[i].checks ?? [])] };
      return [...all.slice(0, i - 1), merged, ...all.slice(i + 1)];
    });

  const parsed = useMemo(() => (cards ?? []).map((c) => (c.on ? readCard(c.text) : {})), [cards]);
  const saveable = (cards ?? []).filter((c, i) => c.on && parsed[i].result);

  function save() {
    if (!cards) return;
    const out: PhotoResult[] = [];
    cards.forEach((c, i) => {
      const r = parsed[i].result;
      if (c.on && r) out.push({ ...r, title: c.title.trim() || 'Untitled song', artist: c.artist.trim(), book: book.trim(), number: c.number });
    });
    if (out.length) onSaveMany(out);
  }

  return (
    <div className="photo">
      <h3>From a photo</h3>
      <p className="hint">Take a picture of a songbook page, or pick photos you already have. Pages with several songs are split for you.</p>
      <div className="row photo-buttons">
        <button className="primary" disabled={busy} onClick={() => camera.current?.click()}>Take a photo</button>
        <button disabled={busy} onClick={() => gallery.current?.click()}>Choose photos</button>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-label="Take a photo" onChange={(e) => start(e.target.files)} />
      <input ref={gallery} type="file" accept="image/*" multiple hidden aria-label="Choose photos" onChange={(e) => start(e.target.files)} />
      {!cards && !busy && <p className="hint">{SIZE_NOTE}</p>}
      {busy && <p role="status" className="photo-status">{status}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {cards && (
        <div className="photo-results">
          <label className="photo-book">
            Songbook
            <input aria-label="Songbook" placeholder="For example Himnario" value={book} onChange={(e) => setBook(e.target.value)} />
          </label>
          <p><strong>Found {cards.length} {cards.length === 1 ? 'song' : 'songs'}</strong>. Check the titles and chords, fix anything that looks wrong, then save.</p>
          {cards.map((c, i) => {
            const p = parsed[i];
            const chords = p.result ? new Set(allChordNames(p.result.lines)).size : 0;
            const lines = p.result ? p.result.lines.filter((l) => l.kind === 'lyric').length : 0;
            return (
              <div key={c.id} className={'photo-card' + (c.on ? '' : ' off')}>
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
      )}
    </div>
  );
}

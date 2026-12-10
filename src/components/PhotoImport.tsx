import { useRef, useState } from 'react';
import type { FoundSong } from '../lib/ocr/split';
import type { PageReader } from '../lib/ocr/reader';
import { PhotoReview, type PhotoResult } from './PhotoReview';
import { SongbookScan } from './SongbookScan';
import './photo.css';

export type { PhotoResult };

interface Props {
  onSaveMany: (results: PhotoResult[]) => void;
  /** Songbook name used last time. */
  lastBook?: string;
  /** For tests: swap the real reader. */
  read?: typeof import('../lib/ocr/reader').readPhotos;
  /** For tests: swap the reader used by the whole-songbook scan. */
  makeReader?: () => Promise<PageReader>;
}

const SIZE_NOTE = 'The first time, the photo reader downloads once (about 6 MB). After that it works without internet.';
const FAIL = "Couldn't read this photo. Try a sharper, well-lit photo, straight above the page.";

export function PhotoImport({ onSaveMany, read, lastBook = '', makeReader }: Props) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [songs, setSongs] = useState<FoundSong[] | null>(null);
  const [book, setBook] = useState(lastBook);
  const [scanning, setScanning] = useState(false);

  async function start(list: FileList | null) {
    const files = list ? [...list] : [];
    if (!files.length) return;
    setError(''); setSongs(null); setBusy(true);
    setStatus('Getting the photo reader ready…');
    try {
      const reader = read ?? (await import('../lib/ocr/reader')).readPhotos;
      const found = await reader(files, (p) =>
        setStatus(p.starting ? 'Getting the photo reader ready…' : `Reading photo ${p.photo} of ${p.total}… ${p.percent}%`),
      );
      if (!found.length) throw new Error('none');
      setSongs(found);
    } catch {
      setError(FAIL);
    } finally {
      setBusy(false);
      setStatus('');
      if (camera.current) camera.current.value = '';
      if (gallery.current) gallery.current.value = '';
    }
  }

  if (scanning) {
    return (
      <div className="photo">
        <SongbookScan book={book} onBook={setBook} onSaveMany={onSaveMany} onClose={() => setScanning(false)} makeReader={makeReader} />
      </div>
    );
  }

  return (
    <div className="photo">
      <h3>From a photo</h3>
      <p className="hint">Take a picture of a songbook page, or pick photos you already have. Pages with several songs are split for you.</p>
      <div className="row photo-buttons">
        <button className="primary" disabled={busy} onClick={() => camera.current?.click()}>Take a photo</button>
        <button disabled={busy} onClick={() => gallery.current?.click()}>Choose photos</button>
      </div>
      <button disabled={busy} onClick={() => setScanning(true)}>Scan a whole songbook</button>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-label="Take a photo" onChange={(e) => start(e.target.files)} />
      <input ref={gallery} type="file" accept="image/*" multiple hidden aria-label="Choose photos" onChange={(e) => start(e.target.files)} />
      {!songs && !busy && <p className="hint">{SIZE_NOTE}</p>}
      {busy && <p role="status" className="photo-status">{status}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {songs && <PhotoReview songs={songs} book={book} onBook={setBook} onSaveMany={onSaveMany} />}
    </div>
  );
}

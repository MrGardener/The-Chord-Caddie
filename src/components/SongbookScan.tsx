import { useEffect, useMemo, useRef, useState } from 'react';
import { layoutPage, type PageLine } from '../lib/ocr/layout';
import type { PageReader } from '../lib/ocr/reader';
import { gapMessage, numberGaps, splitBook } from '../lib/ocr/split';
import { PhotoReview, type PhotoResult } from './PhotoReview';
import { useWakeLock } from './useWakeLock';

interface Page {
  id: number;
  /** Changes whenever the photo is replaced, so a slow read of an old photo is ignored. */
  token: number;
  file: Blob;
  thumb: string;
  status: 'queued' | 'reading' | 'done' | 'failed';
  percent: number;
  lines?: PageLine[];
}

interface Props {
  book: string;
  onBook: (book: string) => void;
  onSaveMany: (results: PhotoResult[]) => void;
  onClose: () => void;
  /** For tests: swap the real reader. */
  makeReader?: () => Promise<PageReader>;
}

const realReader = async () => (await import('../lib/ocr/reader')).createPageReader();

const thumbOf = (f: Blob) => (typeof URL.createObjectURL === 'function' ? URL.createObjectURL(f) : '');
const dropThumb = (t: string) => { if (t && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(t); };

/** Gallery photos in book order: by file name (numbers counted as numbers), then by time. */
export function sortPhotos<T extends { name?: string; lastModified?: number }>(files: T[]): T[] {
  return [...files].sort(
    (a, b) => (a.name ?? '').localeCompare(b.name ?? '', undefined, { numeric: true }) || (a.lastModified ?? 0) - (b.lastModified ?? 0),
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Page after page: each photo is read in the background while the next one is taken. */
export function SongbookScan({ book, onBook, onSaveMany, onClose, makeReader = realReader }: Props) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const retaking = useRef<number | null>(null);
  const nextId = useRef(1);
  const reader = useRef<PageReader | null>(null);
  const working = useRef(false);
  const [pages, setPages] = useState<Page[]>([]);
  const [reviewing, setReviewing] = useState(false);
  const [saved, setSaved] = useState(false);
  const thumbs = useRef(new Set<string>());

  useWakeLock(true);

  const make = (file: Blob): Page => {
    const thumb = thumbOf(file);
    if (thumb) thumbs.current.add(thumb);
    const id = nextId.current++;
    return { id, token: id, file, thumb, status: 'queued', percent: 0 };
  };

  // One reader, one page at a time. The reader stays loaded between pages.
  useEffect(() => {
    if (working.current) return;
    const next = pages.find((p) => p.status === 'queued');
    if (!next) return;
    working.current = true;
    const patch = (p: Partial<Page>) =>
      setPages((all) => all.map((x) => (x.id === next.id && x.token === next.token ? { ...x, ...p } : x)));
    patch({ status: 'reading', percent: 0 });
    (async () => {
      try {
        reader.current ??= await makeReader();
        const lines = await reader.current.read(next.file, (percent) => patch({ percent }));
        patch({ status: 'done', percent: 100, lines: layoutPage(lines) });
      } catch {
        patch({ status: 'failed' });
      } finally {
        working.current = false;
        setPages((all) => [...all]); // look for the next waiting page
      }
    })();
  }, [pages, makeReader]);

  useEffect(() => {
    const urls = thumbs.current;
    return () => {
      urls.forEach(dropThumb);
      void reader.current?.close();
    };
  }, []);

  const unsaved = pages.length > 0 && !saved;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  function addCamera(list: FileList | null) {
    const file = list?.[0];
    if (camera.current) camera.current.value = '';
    const target = retaking.current;
    retaking.current = null;
    if (!file) return;
    const fresh = make(file);
    if (target !== null) {
      const old = pages.find((p) => p.id === target);
      if (old) { dropThumb(old.thumb); thumbs.current.delete(old.thumb); }
      setPages((all) => all.map((p) => (p.id === target ? { ...fresh, id: p.id } : p)));
    } else {
      setPages((all) => [...all, fresh]);
    }
  }

  function addGallery(list: FileList | null) {
    const files = sortPhotos([...(list ?? [])] as File[]);
    if (gallery.current) gallery.current.value = '';
    const fresh = files.map(make);
    if (fresh.length) setPages((all) => [...all, ...fresh]);
  }

  function remove(id: number) {
    const old = pages.find((x) => x.id === id);
    if (old) { dropThumb(old.thumb); thumbs.current.delete(old.thumb); }
    setPages((all) => all.filter((x) => x.id !== id));
  }

  function move(i: number, by: number) {
    setPages((all) => {
      const j = i + by;
      if (j < 0 || j >= all.length) return all;
      const copy = [...all];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
  }

  function retake(id: number) {
    retaking.current = id;
    camera.current?.click();
  }

  function close() {
    if (unsaved && !window.confirm(`You have ${plural(pages.length, 'page', 'pages')} not saved. Leave anyway?`)) return;
    onClose();
  }

  const songs = useMemo(() => splitBook(pages.map((p) => p.lines ?? [])), [pages]);
  const gaps = useMemo(() => numberGaps(songs), [songs]);
  const waiting = pages.filter((p) => p.status === 'queued' || p.status === 'reading').length;
  const failed = pages.filter((p) => p.status === 'failed').length;

  const statusOf = (p: Page, i: number) => {
    if (p.status === 'queued') return 'Waiting…';
    if (p.status === 'reading') return p.percent ? `Reading… ${p.percent}%` : 'Reading…';
    if (p.status === 'failed') return "Couldn't read — retake";
    const n = songs.filter((s) => s.page === i + 1).length;
    if (n) return plural(n, 'song', 'songs');
    return i > 0 ? 'Continues the song above' : 'No songs found';
  };

  return (
    <div className="scan">
      <div className="row scan-head">
        <h3>Scan a whole songbook</h3>
        <button className="link" onClick={close}>Close</button>
      </div>

      {reviewing ? (
        <PhotoReview
          songs={songs}
          book={book}
          onBook={onBook}
          gaps={gaps}
          onBack={() => setReviewing(false)}
          onSaveMany={(r) => { setSaved(true); onSaveMany(r); }}
        />
      ) : (
        <>
          <label className="photo-book">
            Songbook
            <input aria-label="Songbook name" placeholder="For example Himnario" value={book} onChange={(e) => onBook(e.target.value)} />
          </label>
          {!pages.length && <p className="hint">Take a photo of each page, one after another. Each page is read while you take the next one. Songs that carry on to the next page are joined for you.</p>}

          <p role="status" className="scan-count">Pages: {pages.length} · Songs found: {songs.length}</p>

          <button className="primary big scan-next" onClick={() => { retaking.current = null; camera.current?.click(); }}>
            {pages.length ? 'Next page' : 'Take page 1'}
          </button>
          <button onClick={() => gallery.current?.click()}>Add photos from gallery</button>
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-label="Take a page photo" onChange={(e) => addCamera(e.target.files)} />
          <input ref={gallery} type="file" accept="image/*" multiple hidden aria-label="Choose page photos" onChange={(e) => addGallery(e.target.files)} />

          {pages.length > 0 && (
            <ol className="scan-strip" aria-label="Pages">
              {pages.map((p, i) => (
                <li key={p.id} className={'scan-page ' + p.status}>
                  {p.thumb ? <img src={p.thumb} alt={`Page ${i + 1}`} /> : <div className="scan-noimg" aria-hidden="true" />}
                  <div className="scan-info">
                    <strong>Page {i + 1}</strong>
                    <span>{statusOf(p, i)}</span>
                  </div>
                  <div className="scan-actions">
                    <button aria-label={`Move page ${i + 1} earlier`} disabled={i === 0} onClick={() => move(i, -1)}>◀</button>
                    <button aria-label={`Move page ${i + 1} later`} disabled={i === pages.length - 1} onClick={() => move(i, 1)}>▶</button>
                    <button className={p.status === 'failed' ? 'primary' : ''} onClick={() => retake(p.id)}>Retake</button>
                    <button onClick={() => remove(p.id)}>Remove</button>
                  </div>
                </li>
              ))}
            </ol>
          )}

          {gaps.map((g) => (
            <p key={g.from} className="photo-gap" role="note">{gapMessage(g)}</p>
          ))}
          {failed > 0 && <p className="error">{plural(failed, 'page', 'pages')} could not be read. Retake {failed === 1 ? 'it' : 'them'} or remove {failed === 1 ? 'it' : 'them'}.</p>}

          {pages.length > 0 && (
            <button className="primary big" disabled={waiting > 0 || songs.length === 0} onClick={() => setReviewing(true)}>
              {waiting > 0 ? `Reading ${plural(waiting, 'page', 'pages')}…` : `Done — review ${plural(songs.length, 'song', 'songs')}`}
            </button>
          )}
        </>
      )}
    </div>
  );
}

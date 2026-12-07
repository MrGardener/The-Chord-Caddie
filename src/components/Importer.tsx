import { useState } from 'react';
import { fetchPage, importText, ImportResult } from '../lib/parse/importer';
import { allChordNames } from '../lib/parse/chart';

interface Props {
  proxy: string;
  onProxy: (p: string) => void;
  prefill?: { title: string; artist: string };
  onSave: (r: ImportResult & { title: string; artist: string }) => void;
}

export function Importer({ proxy, onProxy, prefill, onSave }: Props) {
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [title, setTitle] = useState(prefill?.title ?? '');
  const [artist, setArtist] = useState(prefill?.artist ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);

  function use(r: ImportResult) {
    setResult(r);
    if (r.title && !title) setTitle(r.title);
    if (r.artist && !artist) setArtist(r.artist);
  }

  async function fromUrl() {
    setError(''); setResult(null); setBusy(true);
    try {
      use(importText(await fetchPage(url.trim(), proxy.trim() || undefined), url.trim()));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function fromPaste() {
    setError(''); setResult(null);
    try { use(importText(text, url.trim() || undefined)); } catch (e) { setError((e as Error).message); }
  }

  const chords = result ? [...new Set(allChordNames(result.lines))] : [];

  return (
    <section className="importer">
      <h2>Add a song</h2>
      <label className="field">
        Song page URL
        <div className="row">
          <input type="url" inputMode="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button className="primary" disabled={!url.trim() || busy} onClick={fromUrl}>{busy ? 'Fetching…' : 'Fetch'}</button>
        </div>
      </label>

      <label className="field">
        Or paste the chart (chords above lyrics), ChordPro, or the page source
        <textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={'[Verse]\nG        D\nWords of the song…'} />
      </label>
      <button disabled={!text.trim()} onClick={fromPaste}>Read pasted text</button>

      <details className="advanced">
        <summary>Advanced: download proxy</summary>
        <p className="hint">Many song sites block downloads from other pages. If you run your own proxy, enter it here. Use <code>{'{url}'}</code> where the page address goes.</p>
        <input type="url" placeholder="https://my-proxy.example/?url={url}" value={proxy} onChange={(e) => onProxy(e.target.value)} />
      </details>

      {error && <p className="error" role="alert">{error}</p>}

      {result && (
        <div className="preview">
          <p>
            Found {result.lines.filter((l) => l.kind === 'lyric').length} lines and {chords.length} chords: <strong>{chords.join(' ')}</strong>
            {result.versionsFound > 1 && <> · picked the simplest of {result.versionsFound} versions</>}
          </p>
          <div className="row">
            <input aria-label="Title" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <input aria-label="Artist" placeholder="Artist" value={artist} onChange={(e) => setArtist(e.target.value)} />
          </div>
          <button className="primary big" onClick={() => onSave({ ...result, title, artist })}>Save for offline</button>
        </div>
      )}
    </section>
  );
}

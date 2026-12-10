import { useEffect, useRef, useState } from 'react';
import './collect.css';
import { fetchPage, importText, ImportResult } from '../lib/parse/importer';
import { allChordNames } from '../lib/parse/chart';
import { PhotoImport, type PhotoResult } from './PhotoImport';
import { Handoff, bookmarkletHref, fromClipboardText, importHandoff, toClipboardText } from '../lib/handoff';

interface Props {
  /** Songbook name used last time, offered again for photo imports. */
  lastBook?: string;
  proxy: string;
  onProxy: (p: string) => void;
  prefill?: { title: string; artist: string };
  incoming?: Handoff;
  onSave: (r: ImportResult & { title: string; artist: string }) => void;
  onSaveMany: (r: PhotoResult[]) => void;
  /** Collect mode: songs go to the queue instead of the single preview. */
  collect: boolean;
  onCollect: (on: boolean) => void;
  /** Adds a song to the queue; resolves with a short message for the player. */
  onQueue: (h: Handoff) => Promise<string>;
}

const appUrl = () => location.origin + location.pathname;

export function Importer({ lastBook, proxy, onProxy, prefill, incoming, onSave, onSaveMany, collect, onCollect, onQueue }: Props) {
  const [url, setUrl] = useState(incoming?.url ?? '');
  const [text, setText] = useState('');
  const [title, setTitle] = useState(prefill?.title ?? '');
  const [artist, setArtist] = useState(prefill?.artist ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const [copied, setCopied] = useState('');
  const [queued, setQueued] = useState('');
  const buttonLink = useRef<HTMLAnchorElement>(null);
  const collectLink = useRef<HTMLAnchorElement>(null);

  function use(r: ImportResult) {
    setResult(r);
    if (r.title && !title) setTitle(r.title);
    if (r.artist && !artist) setArtist(r.artist);
  }

  async function take(h: Handoff) {
    setError(''); setResult(null); setQueued('');
    if (collect && h.candidates.length) {
      try { setQueued(await onQueue(h)); } catch (e) { setError((e as Error).message); }
      return;
    }
    if (h.url) setUrl(h.url);
    if (!h.candidates.length) {
      setError('Only a link was shared. Open the song page and use the Send to Chord Caddie button, or try Fetch.');
      return;
    }
    try { use(importHandoff(h)); setHandoff(h); } catch (e) { setError((e as Error).message); }
  }

  useEffect(() => {
    if (incoming) take(incoming);
    // React won't render javascript: links, so the button's address is set directly.
    buttonLink.current?.setAttribute('href', bookmarkletHref(appUrl()));
    collectLink.current?.setAttribute('href', bookmarkletHref(appUrl(), true));
  }, []);

  async function fromUrl() {
    setError(''); setResult(null); setHandoff(null); setBusy(true);
    try {
      use(importText(await fetchPage(url.trim(), proxy.trim() || undefined), url.trim()));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function fromPaste() {
    setError(''); setResult(null); setHandoff(null);
    try { use(importText(text, url.trim() || undefined)); } catch (e) { setError((e as Error).message); }
  }

  async function fromClipboard() {
    try {
      take(fromClipboardText(await navigator.clipboard.readText()));
    } catch {
      setError('Could not read the clipboard. Long-press the box below and choose Paste instead.');
    }
  }

  async function copy(what: string, value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(what); } catch { setCopied(''); }
  }

  const chords = result ? [...new Set(allChordNames(result.lines))] : [];

  return (
    <section className="importer">
      <h2>Add a song</h2>

      <PhotoImport onSaveMany={onSaveMany} lastBook={lastBook} />

      <label className="collect-toggle">
        <input type="checkbox" checked={collect} onChange={(e) => onCollect(e.target.checked)} />
        Collect several songs
      </label>
      {collect && <p className="hint">Collect mode is on: songs you send or paste go into your queue instead of opening one at a time.</p>}
      {queued && <p role="status"><strong>{queued}</strong></p>}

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
          {handoff && (
            <p className="hint">
              Using the Home Screen app on iPhone? It keeps its own song list.{' '}
              <button className="link" onClick={() => copy('song', toClipboardText(handoff))}>Copy this song</button>, then open the
              app and tap <em>Paste from clipboard</em>.{copied === 'song' && <strong> Copied.</strong>}
            </p>
          )}
        </div>
      )}

      <details className="how" open={!result}>
        <summary>From a song page (works on most sites)</summary>
        <p>
          Add the <strong>Send to Chord Caddie</strong> button to your bookmarks once. Then open any song page, select the chart if
          you want only part of it, and tap the button. The song opens here, ready to save.
        </p>
        <p className="row">
          <a ref={buttonLink} className="bookmarklet" onClick={(e) => e.preventDefault()} draggable>Send to Chord Caddie</a>
          <button onClick={() => copy('button', bookmarkletHref(appUrl()))}>Copy button code</button>
          {copied === 'button' && <strong>Copied.</strong>}
        </p>
        <p className="row">
          <a ref={collectLink} className="collect-link" onClick={(e) => e.preventDefault()} draggable>Collect to Chord Caddie</a>
          <button onClick={() => copy('collect', bookmarkletHref(appUrl(), true))}>Copy collect button code</button>
          {copied === 'collect' && <strong>Copied.</strong>}
        </p>
        <ul className="hint">
          <li><strong>Computer:</strong> drag the green button to your bookmarks bar.</li>
          <li><strong>iPhone / iPad (Safari):</strong> bookmark any page, then edit the bookmark: name it "Send to Chord Caddie" and replace its address with the copied code. On a song page, tap the address bar and choose the bookmark.</li>
          <li><strong>Android (Chrome):</strong> same as iPhone: bookmark a page, edit it, paste the code as its URL. On a song page, type "Send to" in the address bar and tap the bookmark. Or select the chart text and use <em>Share → The Chord Caddie</em>.</li>
        </ul>
        <p><strong>Collecting many songs on Android (Chrome):</strong></p>
        <ol className="hint">
          <li>Make the "Collect to Chord Caddie" bookmark once: tap <em>Copy collect button code</em> above, bookmark any page, edit the bookmark, name it "Collect to Chord Caddie" and paste the code as its address.</li>
          <li>In this app, go to <em>Add</em> and turn on <em>Collect several songs</em>.</li>
          <li>Open your chord site in Chrome and open the first song.</li>
          <li>Tap the address bar, type "Collect" and tap the bookmark "Collect to Chord Caddie". (Or select the chart text and use <em>Share → The Chord Caddie</em>.) The app opens in a new tab and adds the song to your queue.</li>
          <li>Go back to the chord site (swipe back or switch tabs), open the next song and repeat step 4 for every song.</li>
          <li>When you have them all, open the app, go to <em>Add</em>, check the queue, then tap <em>Save all</em>.</li>
        </ol>
      </details>

      <div className="field">
        Paste the chart (chords above lyrics), ChordPro, or the page source
        <button onClick={fromClipboard}>Paste from clipboard</button>
        <textarea aria-label="Chart text" rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder={'[Verse]\nG        D\nWords of the song…'} />
        <button disabled={!text.trim()} onClick={fromPaste}>Read pasted text</button>
      </div>

      <label className="field">
        Song page URL (some sites only)
        <div className="row">
          <input type="url" inputMode="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button className="primary" disabled={!url.trim() || busy} onClick={fromUrl}>{busy ? 'Fetching…' : 'Fetch'}</button>
        </div>
      </label>

      <details className="advanced">
        <summary>Advanced: download proxy</summary>
        <p className="hint">Most song sites block downloads from other pages. If you run your own proxy, enter it here. Use <code>{'{url}'}</code> where the page address goes.</p>
        <input type="url" placeholder="https://my-proxy.example/?url={url}" value={proxy} onChange={(e) => onProxy(e.target.value)} />
      </details>
    </section>
  );
}

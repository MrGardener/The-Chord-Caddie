import { useEffect, useMemo, useState } from 'react';
import type { Song } from '../lib/song';
import type { ChordNaming } from '../lib/theory/chord';
import { chordNameAs } from '../lib/theory/chord';
import { parseChart } from '../lib/parse/chart';
import { layoutRow } from '../lib/nudge';
import {
  CATALOG_KINDS, CATALOG_LANGS, CatalogKind, CatalogLang, CatalogLoad, CatalogSong,
  catalogFirstLine, catalogGroups, filterCatalog, findAdded, loadCatalog,
} from '../lib/songCatalog';
import './catalog.css';

interface Props {
  /** The owner's saved songs (to show which catalog songs are already added). */
  mine: Song[];
  naming: ChordNaming;
  /** Saves the catalog song through the app's normal path (duplicate check included). */
  onAdd: (c: CatalogSong, favorite: boolean) => Promise<Song | undefined | void> | void;
  onOpen: (id: string) => void;
  /** Flips the star on a saved song. */
  onToggleFavorite: (id: string) => void;
  /** Where the catalog files come from; tests pass their own. */
  load?: () => Promise<CatalogLoad>;
}

const authorsText = (c: CatalogSong) => [c.authors.words, c.authors.music && c.authors.music !== c.authors.words ? c.authors.music : undefined].filter(Boolean).join(' / ');

function Star({ on, title, onClick }: { on: boolean; title: string; onClick: () => void }) {
  return (
    <button type="button" className={`icon star ${on ? 'on' : ''}`} aria-pressed={on} aria-label={on ? 'Remove from favorites' : 'Add to favorites'} title={`${on ? 'Remove from favorites' : 'Add to favorites'}: ${title}`} onClick={onClick}>
      {on ? '★' : '☆'}
    </button>
  );
}

/** Read-only chords-over-lyrics view of a catalog chart. */
function ChartPreview({ text, naming }: { text: string; naming: ChordNaming }) {
  const lines = useMemo(() => parseChart(text).lines, [text]);
  return (
    <div className="chart cat-chart" data-testid="catalog-chart" aria-label="Song preview">
      {lines.map((line) => {
        if (line.kind === 'blank') return <div key={line.id} className="blank" />;
        if (line.kind === 'section') return <div key={line.id} className="section">{line.text}</div>;
        if (line.kind === 'text') return <div key={line.id} className="note-line">{line.text}</div>;
        const names = line.chords.map((c) => chordNameAs(c.chord, naming));
        const cols = layoutRow(line.chords.map((c, i) => ({ name: names[i], col: c.col })));
        return (
          <div key={line.id} className="line">
            {line.chords.length > 0 && (
              <div className="chords">
                {names.map((n, i) => <span key={i} className="chord" style={{ left: `${cols[i]}ch` }}>{n}</span>)}
              </div>
            )}
            {line.text && <div className="lyric">{line.text}</div>}
          </div>
        );
      })}
    </div>
  );
}

export function Catalog({ mine, naming, onAdd, onOpen, onToggleFavorite, load = () => loadCatalog() }: Props) {
  const [data, setData] = useState<CatalogLoad | null>(null);
  const [lang, setLang] = useState<CatalogLang | 'all'>(naming === 'solfege' ? 'es' : 'all');
  const [kind, setKind] = useState<CatalogKind | 'all'>('all');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    load().then((d) => live && setData(d)).catch(() => live && setData({ songs: [], missing: ['en', 'es'] }));
    return () => { live = false; };
    // The catalog is fetched once, when this view opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shown = useMemo(() => (data ? filterCatalog(data.songs, { lang, kind, q }) : []), [data, lang, kind, q]);
  const groups = useMemo(() => (q.trim() ? [{ letter: '', songs: shown }] : catalogGroups(shown)), [shown, q]);

  if (!data) return <section className="catalog"><p className="hint" role="status">Loading the catalog…</p></section>;
  if (!data.songs.length) {
    return (
      <section className="catalog">
        <p className="library-none" role="status">Catalog not available yet.</p>
        <p className="hint">Open this page once with internet and the catalog will be kept for offline use.</p>
      </section>
    );
  }

  const open = openId ? data.songs.find((c) => c.id === openId) : undefined;
  if (open) {
    const added = findAdded(open, mine);
    const a = open.authors;
    const add = async (favorite: boolean) => { setBusy(true); try { await onAdd(open, favorite); } finally { setBusy(false); } };
    const star = () => (added ? onToggleFavorite(added.id) : add(true));
    return (
      <section className="catalog cat-preview">
        <button type="button" className="cat-back" onClick={() => setOpenId(null)}>← Back to the catalog</button>
        <div className="cat-title-row">
          <h2>{open.title}</h2>
          <Star on={!!added?.favorite} title={open.title} onClick={star} />
        </div>
        <dl className="cat-facts">
          {a.words && <><dt>Words</dt><dd>{a.words}</dd></>}
          {a.music && <><dt>Music</dt><dd>{a.music}</dd></>}
          {a.translator && <><dt>Translation</dt><dd>{a.translator}</dd></>}
          {open.year !== undefined && <><dt>Year</dt><dd>{open.year}</dd></>}
          <dt>Rights</dt><dd>{open.rightsNote || open.rights}</dd>
          {open.source.url && <><dt>Source</dt><dd><a href={open.source.url} target="_blank" rel="noreferrer">{open.source.name || open.source.url}</a></dd></>}
          {open.chordsBy === 'The Chord Caddie' && <><dt>Chords</dt><dd>The Chord Caddie</dd></>}
        </dl>
        <div className="cat-actions">
          {added ? (
            <button type="button" className="primary" onClick={() => onOpen(added.id)}>Open</button>
          ) : (
            <button type="button" className="primary" disabled={busy} onClick={() => add(false)}>Add to my songs</button>
          )}
          {added && <span className="cat-added">In my songs</span>}
        </div>
        <ChartPreview text={open.text} naming={naming} />
      </section>
    );
  }

  return (
    <section className="catalog">
      <div className="library-tools">
        <input type="search" placeholder="Search title, words, author…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the catalog" />
        <div className="library-filters" role="group" aria-label="Language">
          {[{ id: 'all' as const, label: 'All' }, ...CATALOG_LANGS].map((l) => (
            <button key={l.id} type="button" className="chip" aria-pressed={lang === l.id} onClick={() => setLang(l.id)}>{l.label}</button>
          ))}
        </div>
        <div className="library-filters" role="group" aria-label="Kind of song">
          {CATALOG_KINDS.map((k) => (
            <button key={k.id} type="button" className="chip" aria-pressed={kind === k.id} onClick={() => setKind(kind === k.id ? 'all' : k.id)}>{k.label}</button>
          ))}
        </div>
        {data.missing.length > 0 && <p className="hint">Some songs are not available yet ({data.missing.map((m) => (m === 'es' ? 'Español' : 'English')).join(', ')}).</p>}
      </div>
      {shown.length === 0 ? (
        <p className="library-none">No catalog songs match.</p>
      ) : (
        groups.map((g) => (
          <div key={g.letter || 'results'} className="library-groupbox">
            {g.letter && <h3 className="library-group">{g.letter}</h3>}
            <ul className="song-list">
              {g.songs.map((c) => {
                const added = findAdded(c, mine);
                const meta = [authorsText(c), c.year].filter(Boolean).join(' · ');
                return (
                  <li key={c.id}>
                    <button type="button" className="song-item" onClick={() => setOpenId(c.id)}>
                      <span className="t">{c.title}{added && <span className="cat-added"> · In my songs</span>}</span>
                      <span className="a">{catalogFirstLine(c)}</span>
                      {meta && <span className="a">{meta}</span>}
                      {c.chordsBy === 'The Chord Caddie' && <span className="a">Chords: The Chord Caddie</span>}
                    </button>
                    <Star on={!!added?.favorite} title={c.title} onClick={() => (added ? onToggleFavorite(added.id) : onAdd(c, true))} />
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}

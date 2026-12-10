import { useState } from 'react';
import type { QueuedSong } from '../lib/collect';
import type { ImportResult } from '../lib/parse/importer';
import './collect.css';

export type CollectedResult = ImportResult & { title: string; artist: string };

interface Props {
  items: QueuedSong[];
  onEdit: (id: string, patch: { title?: string; artist?: string }) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
  /** Runs the songs through the normal save path (with the duplicate check). Resolves when done. */
  onSaveMany: (results: CollectedResult[]) => Promise<unknown> | void;
  /** Called with the ids that were handled, so they can leave the queue. */
  onDone: (ids: string[]) => void;
}

function previewText(item: QueuedSong): string {
  return item.result.lines.slice(0, 40).map((l) => {
    if (l.kind !== 'lyric' || !l.chords.length) return l.text;
    return `${l.chords.map((c) => c.chord).join(' ')}\n${l.text}`;
  }).join('\n');
}

export function CollectQueue({ items, onEdit, onRemove, onClear, onSaveMany, onDone }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!items.length) return null;

  async function saveAll() {
    const batch = items;
    setBusy(true);
    try {
      await onSaveMany(batch.map((q) => ({ ...q.result, title: q.title.trim() || 'Untitled song', artist: q.artist.trim() })));
      onDone(batch.map((q) => q.id));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="collect" aria-label="Your queue">
      <h3>Your queue ({items.length} {items.length === 1 ? 'song' : 'songs'})</h3>
      <p className="hint">Check each song, fix the title if needed, then save them all in one go.</p>
      <ul className="collect-list">
        {items.map((q) => (
          <li key={q.id} className="collect-item">
            <div className="collect-head">
              <div className="row">
                <input aria-label={`Title for ${q.title || 'song'}`} placeholder="Title" value={q.title} onChange={(e) => onEdit(q.id, { title: e.target.value })} />
                <input aria-label={`Artist for ${q.title || 'song'}`} placeholder="Artist" value={q.artist} onChange={(e) => onEdit(q.id, { artist: e.target.value })} />
              </div>
              <button className="collect-remove" aria-label={`Remove ${q.title || 'song'}`} onClick={() => onRemove(q.id)}>×</button>
            </div>
            <div className="collect-meta">
              {q.site ?? 'Pasted text'} · {q.chordCount} {q.chordCount === 1 ? 'chord' : 'chords'}{' '}
              <button className="link" aria-expanded={open === q.id} onClick={() => setOpen(open === q.id ? null : q.id)}>
                {open === q.id ? 'Hide preview' : 'Preview'}
              </button>
            </div>
            {open === q.id && <pre className="collect-preview">{previewText(q)}</pre>}
          </li>
        ))}
      </ul>
      <div className="collect-actions">
        <button className="primary big" disabled={busy} onClick={saveAll}>{busy ? 'Saving…' : `Save all (${items.length})`}</button>
        {confirmClear ? (
          <>
            <button onClick={() => { setConfirmClear(false); onClear(); }}>Yes, clear the queue</button>
            <button onClick={() => setConfirmClear(false)}>Keep it</button>
          </>
        ) : (
          <button onClick={() => setConfirmClear(true)}>Clear queue</button>
        )}
      </div>
    </section>
  );
}

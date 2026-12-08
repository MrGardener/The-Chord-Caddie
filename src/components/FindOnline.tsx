import { useEffect, useRef, useState } from 'react';
import { Candidate, SOURCE_LABELS, lookupSong } from '../lib/lookup';

interface Props {
  title: string;
  artist: string;
  onUse: (c: Candidate, replace: boolean) => void;
  /** Replaceable for tests. */
  search?: typeof lookupSong;
}

const WORDS: Record<string, string> = { high: 'Good match', medium: 'Maybe', low: 'Unlikely' };

export function FindOnline({ title, artist, onUse, search = lookupSong }: Props) {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [found, setFound] = useState<Candidate[]>([]);
  const [replace, setReplace] = useState(false);
  const [playing, setPlaying] = useState<number | null>(null);
  const [used, setUsed] = useState<number | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const stop = () => { audio.current?.pause(); audio.current = null; setPlaying(null); };
  useEffect(() => () => { audio.current?.pause(); }, []);

  async function find() {
    stop();
    setState('busy');
    setUsed(null);
    try {
      setFound(await search({ title, artist }));
      setState('done');
    } catch {
      setState('error');
    }
  }

  function toggle(i: number, url: string) {
    if (playing === i) return stop();
    stop();
    const a = new Audio(url);
    a.onended = () => setPlaying((p) => (p === i ? null : p));
    a.onerror = () => setPlaying((p) => (p === i ? null : p));
    audio.current = a;
    setPlaying(i);
    void a.play().catch(() => setPlaying(null));
  }

  function close() { stop(); setFound([]); setState('idle'); }

  return (
    <div className="find">
      <h3>Find details online</h3>
      <p className="hint">Searches Apple Music and MusicBrainz with the song's title and artist. Nothing is sent until you tap the button.</p>
      <button type="button" onClick={find} disabled={!online || state === 'busy' || !title.trim()}>
        {state === 'busy' ? 'Searching…' : 'Find details online'}
      </button>
      {!online && <p className="hint" role="status">Needs internet</p>}
      {state === 'error' && <p className="hint" role="alert">Couldn't reach the music sites. Check your connection and try again.</p>}
      {used !== null && <p className="hint" role="status">Filled in. Press Save to keep it.</p>}
      {state === 'done' && found.length === 0 && <p className="hint" role="status">Nothing found for this song.</p>}
      {state === 'done' && found.length > 0 && (
        <>
          <label className="check"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Replace what's there</label>
          <ul className="finds">
            {found.map((c, i) => (
              <li key={`${c.source}-${i}`} className="find-card">
                {c.artworkUrl
                  ? <img src={c.artworkUrl} alt="" width={56} height={56} onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
                  : <div className="art-empty" aria-hidden="true">♪</div>}
                <div className="find-text">
                  <strong>{c.title}</strong>
                  <span>{c.artist || 'Unknown artist'}</span>
                  <small>{[c.album, c.year, c.genre].filter(Boolean).join(' · ')}</small>
                  <small>{SOURCE_LABELS[c.source]} · {WORDS[c.confidence]}</small>
                </div>
                <div className="find-btns">
                  {c.previewUrl && (
                    <button type="button" aria-label={`${playing === i ? 'Stop' : 'Play'} preview of ${c.title}`} onClick={() => toggle(i, c.previewUrl!)}>
                      {playing === i ? '■' : '▶'}
                    </button>
                  )}
                  <button type="button" className="primary" onClick={() => { onUse(c, replace); setUsed(i); }}>Use this</button>
                </div>
              </li>
            ))}
          </ul>
          <button type="button" onClick={close}>None of these</button>
        </>
      )}
    </div>
  );
}

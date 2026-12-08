import { useEffect, useRef, useState } from 'react';

/** Plays a short sample of the song. Hidden by the caller when there is no sample. */
export function PreviewButton({ url }: { url: string }) {
  const [on, setOn] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => { audio.current?.pause(); }, []);

  function toggle() {
    if (on) { audio.current?.pause(); setOn(false); return; }
    const a = audio.current ?? new Audio(url);
    audio.current = a;
    a.onended = () => setOn(false);
    a.onerror = () => setOn(false);
    a.currentTime = 0;
    setOn(true);
    void a.play().catch(() => setOn(false));
  }

  return <button type="button" className="listen-btn" onClick={toggle}>{on ? '■ Stop' : '▶ Listen'}</button>;
}

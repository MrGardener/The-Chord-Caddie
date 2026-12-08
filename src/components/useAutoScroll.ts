import { RefObject, useEffect, useRef, useState } from 'react';
import { Section, Jump, scrollStep } from '../lib/sections';

export const READ_AT = 0.3; // reading line, as a fraction of the visible chart height

/** Line index sitting on the reading line. Lines are the scroller's `[data-line]` children. */
export function lineAt(el: HTMLElement, lines: HTMLElement[]): number {
  const y = el.scrollTop + el.clientHeight * READ_AT;
  let lo = 0, hi = lines.length - 1, ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].offsetTop <= y) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

export function useAutoScroll(ref: RefObject<HTMLElement | null>, sections: Section[], speed: number) {
  const [playing, setPlaying] = useState(false);
  const [jumpNote, setJumpNote] = useState('');
  const speedRef = useRef(speed);
  speedRef.current = speed;

  useEffect(() => {
    const el = ref.current;
    if (!playing || !el) return;
    const lines = Array.from(el.querySelectorAll<HTMLElement>('[data-line]'));
    let jump: Jump | null = null;
    let prev = lineAt(el, lines);
    let pos = el.scrollTop;
    let last = performance.now();
    let raf = 0;
    let noteTimer = 0;
    const goTo = (i: number) => {
      const target = lines[Math.min(i, lines.length - 1)];
      pos = Math.max(0, target.offsetTop - el.clientHeight * READ_AT + 1);
      el.scrollTop = pos;
    };
    const flash = (msg: string, line: number) => {
      setJumpNote(msg);
      lines[line]?.classList.add('flash');
      window.clearTimeout(noteTimer);
      noteTimer = window.setTimeout(() => { setJumpNote(''); lines.forEach((l) => l.classList.remove('flash')); }, 2500);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (Math.abs(el.scrollTop - pos) > 2) pos = el.scrollTop; // the player scrolled by hand
      pos += speedRef.current * dt;
      el.scrollTop = pos;
      const cur = lineAt(el, lines);
      const step = scrollStep(sections, prev, cur, jump);
      if (step.kind === 'jump') {
        goTo(step.toLine);
        flash(`↑ Back to ${sections[step.jump.target].name}`, step.toLine);
        prev = step.toLine;
      } else if (step.kind === 'return') {
        if (step.toLine >= lines.length) { setPlaying(false); return; }
        goTo(step.toLine);
        flash('↓ Continuing', step.toLine);
        prev = step.toLine;
      } else {
        prev = cur;
      }
      jump = step.jump;
      if (step.kind === 'none' && !jump && el.scrollTop + el.clientHeight >= el.scrollHeight - 1) {
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); window.clearTimeout(noteTimer); };
  }, [playing, sections, ref]);

  return { playing, setPlaying, jumpNote };
}

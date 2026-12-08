// Section detection and smart chorus jumps for auto-scroll.
import type { Line } from './parse/chart';

export interface Section {
  name: string;
  key: string;
  start: number; // line index of the header
  end: number; // exclusive
  hasBody: boolean;
  /** Index of the earlier, written-out section this header refers back to. */
  refTo?: number;
}

export function sectionKey(name: string): string {
  return name.toLowerCase().replace(/repeat|[x×]\s*\d+|\d+|[():]/g, '').replace(/\s+[ivx]+\s*$/, '').replace(/\s+/g, ' ').trim();
}

export function findSections(lines: Line[]): Section[] {
  const out: Section[] = [];
  lines.forEach((l, i) => {
    if (l.kind !== 'section') return;
    if (out.length) out[out.length - 1].end = i;
    out.push({ name: l.text, key: sectionKey(l.text), start: i, end: lines.length, hasBody: false });
  });
  for (const s of out) {
    // A header followed straight away by a blank line (or the end) stands alone: "play the chorus here".
    const after = lines[s.start + 1];
    if (!after || after.kind === 'blank') { s.end = Math.min(s.end, s.start + 1); continue; }
    // Words after a blank line with no header of their own are a new stanza, not part of this section.
    let seen = false;
    for (let i = s.start + 1; i < s.end; i++) {
      const k = lines[i].kind;
      if (k === 'lyric' || k === 'text') seen = true;
      else if (k === 'blank' && seen && i + 1 < s.end && lines[i + 1].kind !== 'section') { s.end = i; break; }
    }
    s.hasBody = lines.slice(s.start + 1, s.end).some((l) => l.kind === 'lyric' || l.kind === 'text');
  }
  out.forEach((s, i) => {
    if (s.hasBody) return;
    for (let j = i - 1; j >= 0; j--) {
      if (out[j].key === s.key && out[j].hasBody) { s.refTo = j; break; }
    }
  });
  return out;
}

export interface Jump { from: number; target: number }
export type ScrollAction =
  | { kind: 'none'; jump: Jump | null }
  | { kind: 'jump'; toLine: number; jump: Jump }
  | { kind: 'return'; toLine: number; jump: null };

/**
 * Decide what the scroller should do as the reading line moves from `prevLine` to `line`.
 * A reference header (e.g. a bare "[Chorus]") sends the view up to the written-out chorus;
 * reaching the end of that chorus sends it back to just after the reference.
 */
export function scrollStep(sections: Section[], prevLine: number, line: number, jump: Jump | null): ScrollAction {
  if (jump) {
    if (line >= sections[jump.target].end) return { kind: 'return', toLine: sections[jump.from].end, jump: null };
    return { kind: 'none', jump };
  }
  if (line <= prevLine) return { kind: 'none', jump: null };
  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];
    if (s.refTo !== undefined && s.start > prevLine && s.start <= line) {
      return { kind: 'jump', toLine: sections[s.refTo].start, jump: { from: i, target: s.refTo } };
    }
  }
  return { kind: 'none', jump: null };
}

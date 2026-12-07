// Left / right chord movement. Each chord keeps both a character column and a beat-grid slot,
// so switching alignment mode never loses a position.

export type AlignMode = 'char' | 'beat';

/** Grid slots per lyric line: 2 bars of 4/4 in eighth notes. */
export const SLOTS = 16;

interface Pos { col: number; beat: number }
interface LineLike { text: string; chords: Pos[] }

export const lineWidth = (l: { text: string }) => Math.max(l.text.length, SLOTS);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export const colToBeat = (col: number, width: number) => clamp(Math.round((col / width) * SLOTS), 0, SLOTS - 1);
export const beatToCol = (beat: number, width: number) => Math.round((beat * width) / SLOTS);

/** Move chord `index` one step left (-1) or right (+1). Chords never pass their neighbours. */
export function nudge<L extends LineLike>(line: L, index: number, dir: -1 | 1, mode: AlignMode): L {
  const w = lineWidth(line);
  const prev = line.chords[index - 1];
  const next = line.chords[index + 1];
  const cur = line.chords[index];
  let col = cur.col;
  let beat = cur.beat;
  if (mode === 'char') {
    col = clamp(cur.col + dir, prev ? prev.col + 1 : 0, next ? next.col - 1 : w);
    beat = colToBeat(col, w);
  } else {
    beat = clamp(cur.beat + dir, prev ? prev.beat + 1 : 0, next ? next.beat - 1 : SLOTS - 1);
    col = beatToCol(beat, w);
  }
  const chords = line.chords.map((c, i) => (i === index ? { ...c, col, beat } : c));
  return { ...line, chords };
}

export function displayCol(p: Pos, line: { text: string }, mode: AlignMode): number {
  return mode === 'char' ? p.col : beatToCol(p.beat, lineWidth(line));
}

/**
 * Lay chord names out on one monospace row. Returns each chord's final column; a chord is pushed
 * right only as far as needed to stay readable after the previous one.
 */
export function layoutRow(items: { name: string; col: number }[]): number[] {
  const out: number[] = [];
  let end = -1;
  for (const it of items) {
    const col = Math.max(it.col, end + 1);
    out.push(col);
    end = col + it.name.length;
  }
  return out;
}

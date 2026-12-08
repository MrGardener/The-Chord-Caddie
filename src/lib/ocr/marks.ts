// Reads the small marks after a chord's letters from where the reader boxed each character:
// a full-height mark sitting on the baseline is a sharp (#), a small mark that floats above
// the baseline is a raised 7. Pure functions, no DOM.
import type { OcrSymbol } from './layout';

export interface MarkRead {
  /** The chord part with every mark that could be decided written out ("Fa#m7"). */
  text: string;
  /** False when some mark could not be told apart: `text` keeps what the reader printed for it. */
  sure: boolean;
  /** A sharp the reader dropped, found from a letter box that is far too wide. */
  hidden: boolean;
}

const ROOT = /^(Do|Re|Mi|Fa|Sol|La|Si)/;
/** Characters the reader makes of a # or a raised 7. */
const MARKISH = /^(?:[^\p{L}\p{N}\s]|[4tiIl1á])$/u;
/** Roots whose sharp minor is common in the songbook (F#m, C#m, G#m). */
const SHARP_ROOTS = new Set(['Do', 'Fa', 'Sol']);

export type MarkKind = '#' | '7' | '?';

/** What one mark is, from its box against the chord's capital letter and baseline. */
export function markKind(box: OcrSymbol['bbox'], cap: number, baseline: number): MarkKind {
  const h = (box.y1 - box.y0) / cap;
  const up = (baseline - box.y1) / cap;
  if (h <= 0.8 && up >= 0.18) return '7';
  // A box that runs well below the baseline or far above the cap has caught something else (a bracket, a descender).
  if (h >= 0.7 && h <= 1.15 && up <= 0.17 && up >= -0.12) return '#';
  return '?';
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** A glyph box much wider than that letter normally is has swallowed the sharp next to it. */
function tooWide(s: OcrSymbol, cap: number): boolean {
  const w = s.bbox.x1 - s.bbox.x0;
  if (s.text === 'm') return w > cap * 1.35;
  return w > cap;
}

/**
 * Looks at the boxes of one chord part (no dashes or brackets). Null when the part does not
 * start like a solfège chord, so there is nothing to read from the boxes.
 */
export function readMarks(syms: OcrSymbol[]): MarkRead | null {
  if (!syms.length || syms.some((s) => [...s.text].length !== 1)) return null;
  const text = syms.map((s) => s.text).join('');
  const root = ROOT.exec(text)?.[0];
  if (!root) return null;
  const cap = syms[0].bbox.y1 - syms[0].bbox.y0;
  if (cap < 6) return null;
  const rest = syms.slice(root.length);
  let i = 0;
  const before: OcrSymbol[] = [];
  while (i < rest.length && rest[i].text !== 'm' && MARKISH.test(rest[i].text)) before.push(rest[i++]);
  const m = rest[i]?.text === 'm' ? rest[i++] : undefined;
  const after: OcrSymbol[] = [];
  while (i < rest.length && MARKISH.test(rest[i].text)) after.push(rest[i++]);
  const tail = rest.slice(i).map((s) => s.text).join('');
  if (!/^\d*$/.test(tail)) return null;

  const letters = [...syms.slice(0, root.length), ...(m ? [m] : [])];
  const baseline = median(letters.map((s) => s.bbox.y1));
  let sure = true;
  const write = (marks: OcrSymbol[]): string => {
    let out = '';
    let last: MarkKind | null = null;
    for (const s of marks) {
      const k = markKind(s.bbox, cap, baseline);
      if (k === '?') { out += s.text; sure = false; last = null; continue; }
      if (k !== last) out += k; // a sharp read as two pieces ("tt") is still one sharp
      last = k;
    }
    return out;
  };

  let out = root;
  if (m) {
    // Marks squeezed between the root and the m can only be the sharp.
    if (before.length) out += '#';
    out += 'm' + write(after);
  } else {
    out += write([...before, ...after]);
  }
  out += tail;

  let hidden = false;
  if (m && SHARP_ROOTS.has(root) && !out.includes('#') && letters.slice(1).some((s) => tooWide(s, cap))) {
    out = root + '#' + out.slice(root.length);
    hidden = true;
  }
  return { text: out, sure, hidden };
}

// Turns the words a photo reader found into chart lines: chords sit above the lyric
// words they were printed over. Pure functions, no DOM.
import { isChord } from '../theory/chord';

export interface OcrBox { x0: number; y0: number; x1: number; y1: number }
export interface OcrWord { text: string; bbox: OcrBox; confidence: number }
export interface OcrLine { words: OcrWord[] }

export interface PageLine {
  /** Chart text for this line. A lyric line carries its chord line above it, joined with "\n". */
  text: string;
  /** The lyric (or heading) text alone, without chords. */
  lyric: string;
  hasChords: boolean;
  /** A chord line with nothing under it. */
  chordsOnly: boolean;
  height: number;
  top: number;
}

const DASHES = /^[-–—]+$/;
const IGNORABLE = /^(\/+|[-–—]+|\(|\)|\|)$/;
const SPECK = /^[^\p{L}\p{N}?'’!”"\-–—/()]+$/u;

/** Fix the usual reading mistakes of one chord part. Returns null when it is not a chord. */
function fixPart(part: string, allowWeak: boolean): { name: string; strong: boolean } | null {
  // So| → Sol, S0l → Sol, D0 → Do
  const p = part.replace(/^So[|!1Il]/, 'Sol').replace(/^S0l/, 'Sol').replace(/^D0/, 'Do');
  if (isChord(p)) return { name: p, strong: true };
  // # read as t, tt, 4t (or i before m); sus4 read as sus5 / suss
  if (allowWeak) {
    const sharp = /^(Do|Re|Mi|Fa|Sol|La|Si)(m?)(?:4t|tt|t|i)$/.exec(p);
    if (sharp) return { name: sharp[1] + sharp[2] + '#', strong: false };
    const mid = /^(Do|Re|Mi|Fa|Sol|La|Si)[4tiIlá]{1,3}(m.*)$/.exec(p);
    if (mid) {
      const rest = fixPart(mid[1] + mid[2], true);
      if (rest) return { name: mid[1] + '#' + rest.name.slice(mid[1].length), strong: false };
    }
    if (p === 'So') return { name: 'Sol', strong: false };
    const sus = /^(.*sus)[s5e]$/.exec(p);
    if (sus && isChord(sus[1] + '4')) return { name: sus[1] + '4', strong: false };
  }
  // a small raised 7 read as one or two punctuation marks or look-alike letters
  const tail = /^(.*?[^\d])((?:[^\w\s]|[lI1yY]){1,2})$/.exec(p);
  if (tail && isChord(tail[1])) {
    if (/^[?'’‘!”"“`´]+$/.test(tail[2])) return { name: tail[1] + '7', strong: true };
    if (allowWeak) return { name: tail[1] + '7', strong: false };
  }
  return null;
}

interface ChordToken { name: string; strong: boolean }

/** One whitespace token as chords: "Sol", "(Re7)", "Sol-Do-Sol". Null when any part is not a chord. */
function readToken(tok: string, allowWeak: boolean): ChordToken | null {
  let t = tok;
  const open = /^\(/.test(t) ? '(' : '';
  const close = /\)$/.test(t) ? ')' : '';
  t = t.replace(/^\(/, '').replace(/\)$/, '');
  const dashed = /^[-–—]/.test(t) ? t.match(/^[-–—]+/)![0] : '';
  const dashedEnd = /[-–—]$/.test(t) ? t.match(/[-–—]+$/)![0] : '';
  const core = t.slice(dashed.length, t.length - dashedEnd.length);
  if (!core) return null;
  const parts = core.split(/([-–—]+)/);
  const out: string[] = [];
  let strong = true;
  for (const p of parts) {
    if (!p) continue;
    if (DASHES.test(p)) { out.push(p); continue; }
    const f = fixPart(p, allowWeak);
    if (!f) return null;
    if (!f.strong) strong = false;
    out.push(f.name);
  }
  return { name: open + dashed + out.join('') + dashedEnd + close, strong };
}

interface Tok { text: string; x0: number; x1: number; chord: boolean; height: number }

/** Join a raised mark that was read as its own word ("Re" "7") to the chord before it. */
function mergeRaised(words: OcrWord[], cw: number): OcrWord[] {
  const out: OcrWord[] = [];
  for (const w of words) {
    const prev = out[out.length - 1];
    if (prev && /^[7?'’!”"|1l]$/.test(w.text) && w.bbox.x0 - prev.bbox.x1 <= cw * 0.8 && isChord(prev.text)) {
      out[out.length - 1] = { text: prev.text + w.text, bbox: { ...prev.bbox, x1: w.bbox.x1 }, confidence: prev.confidence };
    } else out.push(w);
  }
  return out;
}

const median = (xs: number[]): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

const cleanWord = (w: OcrWord): OcrWord => ({ ...w, text: w.text.trim() });

const charWidth = (w: OcrWord): number => (w.bbox.x1 - w.bbox.x0) / Math.max(1, [...w.text].length);

interface Row {
  words: OcrWord[];
  y0: number;
  y1: number;
  mid: number;
  height: number;
}

/** Specks at the edges of a row (page edge, stray marks): lone symbols, or one or two unsure characters set apart. */
function dropEdgeSpecks(words: OcrWord[]): OcrWord[] {
  const out = [...words];
  const cw = median(out.map(charWidth)) || 8;
  const solfegeRow = out.filter((w) => /^\(?(Do|Re|Mi|Fa|Sol|La|Si)/.test(w.text) && isChord(w.text)).length >= 2;
  const speck = (w: OcrWord, neighbour: OcrWord, gap: number): boolean => {
    const len = [...w.text].length;
    if (/^[>,=~“”«»<•*|;:_`´’'.]$/u.test(w.text)) return true;
    if (len > 2 || /^\d+[.)]?$/.test(w.text) || /^\/+$/.test(w.text) || /^[-–—]+$/.test(w.text)) return false;
    // Far from the rest of the row (page edge shadows, margin notes): never part of the song.
    if (gap >= cw * 6 && (!isChord(w.text) || !isChord(neighbour.text) || (solfegeRow && !/^\(?(Do|Re|Mi|Fa|Sol|La|Si)/.test(w.text)))) return true;
    const apart = gap >= cw * 2.5 && !isChord(w.text) && !isChord(neighbour.text);
    return (w.confidence < 70 && !isChord(w.text)) || apart && w.confidence < 90;
  };
  while (out.length > 1 && speck(out[out.length - 1], out[out.length - 2], out[out.length - 1].bbox.x0 - out[out.length - 2].bbox.x1)) out.pop();
  while (out.length > 1 && speck(out[0], out[1], out[1].bbox.x0 - out[0].bbox.x1)) out.shift();
  return out;
}

function toRow(words: OcrWord[]): Row {
  const sorted = dropEdgeSpecks(words.map(cleanWord).filter((w) => w.text).sort((a, b) => a.bbox.x0 - b.bbox.x0));
  const y0 = Math.min(...sorted.map((w) => w.bbox.y0));
  const y1 = Math.max(...sorted.map((w) => w.bbox.y1));
  return { words: sorted, y0, y1, mid: (y0 + y1) / 2, height: median(sorted.map((w) => w.bbox.y1 - w.bbox.y0)) };
}

/** Rows top to bottom; pieces the reader put on one visual row (even in separate blocks) are joined. */
function buildRows(lines: OcrLine[]): Row[] {
  const rows = lines.filter((l) => l.words.some((w) => w.text.trim())).map((l) => toRow(l.words));
  rows.sort((a, b) => a.mid - b.mid);
  const merged: Row[] = [];
  for (const r of rows) {
    const prev = merged[merged.length - 1];
    if (prev) {
      const overlap = Math.min(prev.y1, r.y1) - Math.max(prev.y0, r.y0);
      const small = Math.min(prev.y1 - prev.y0, r.y1 - r.y0);
      const sameSide = r.words[0].bbox.x0 >= prev.words[prev.words.length - 1].bbox.x1 - 2 || r.words[r.words.length - 1].bbox.x1 <= prev.words[0].bbox.x0 + 2;
      if (small > 0 && overlap > small * 0.6 && sameSide) {
        merged[merged.length - 1] = toRow([...prev.words, ...r.words]);
        continue;
      }
    }
    merged.push(r);
  }
  return merged;
}

interface Classified {
  row: Row;
  chord: boolean;
  tokens: Tok[];
  conf: number;
}

const SOLFEGE = /^\(?(Do|Re|Mi|Fa|Sol|La|Si)/;

function classify(row: Row): Classified {
  const cw = median(row.words.map(charWidth)) || 8;
  const words = mergeRaised(row.words, cw);
  type Read = { w: OcrWord; c: ChordToken | 'mark' | 'drop' | null };
  const read = (allowWeak: boolean): Read[] => {
    const all: Read[] = words.map((w) => ({
      w,
      c: /^(\/+|[-–—]+)$/.test(w.text) ? 'mark' : IGNORABLE.test(w.text) || SPECK.test(w.text) ? 'drop' : readToken(w.text, allowWeak),
    }));
    // The book writes solfège: a lone English letter among solfège chords is a speck.
    const solfege = all.filter((x) => x.c && typeof x.c === 'object' && SOLFEGE.test(x.c.name)).length;
    return solfege < 2 ? all : all.map((x) => (x.c && typeof x.c === 'object' && !SOLFEGE.test(x.c.name) ? { ...x, c: 'drop' as const } : x));
  };
  const stats = (t: Read[]) => {
    const chords = t.filter((x) => x.c && typeof x.c === 'object') as { c: ChordToken }[];
    return { chords: chords.length, strong: chords.filter((x) => x.c.strong).length, junk: t.filter((x) => !x.c) };
  };
  let tried = read(false);
  let s = stats(tried);
  // Weak repairs (t for #, l for 7) only on lines that already hold a sure chord.
  if (s.junk.length && s.strong >= 1) {
    const again = read(true);
    const s2 = stats(again);
    if (s2.junk.length < s.junk.length) { tried = again; s = s2; }
  }
  const junkOk =
    s.junk.length === 0 ||
    (s.chords >= 3 && s.junk.length <= Math.max(1, Math.floor(s.chords / 5)) && s.junk.every((j) => j.w.text.length <= 4));
  const chord = s.chords >= 1 && s.strong >= 1 && junkOk;
  const tokens: Tok[] = chord
    ? tried
        .filter((x) => x.c !== 'drop' && x.c !== null)
        .map(({ w, c }) => ({
          text: typeof c === 'object' && c ? c.name : w.text,
          x0: w.bbox.x0,
          x1: w.bbox.x1,
          chord: typeof c === 'object',
          height: w.bbox.y1 - w.bbox.y0,
        }))
    : [];
  return { row, chord, tokens, conf: weightedConfidence(row.words) };
}

function weightedConfidence(words: OcrWord[]): number {
  let n = 0, sum = 0;
  for (const w of words) { const l = Math.max(1, w.text.length); n += l; sum += l * w.confidence; }
  return n ? sum / n : 0;
}

/** Column in the lyric text under x. */
function columnFor(x: number, words: OcrWord[], offsets: number[], textLen: number, avg: number): number {
  const first = words[0], last = words[words.length - 1];
  if (x < first.bbox.x0) return Math.max(0, Math.round((x - first.bbox.x0) / avg));
  if (x >= last.bbox.x1) return textLen + Math.max(0, Math.round((x - last.bbox.x1) / avg));
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (x <= w.bbox.x1) {
      if (x < w.bbox.x0) return offsets[i]; // in the gap before this word
      const col = Math.round((x - w.bbox.x0) / charWidth(w));
      return offsets[i] + Math.min(col, [...w.text].length - 1);
    }
  }
  return textLen;
}

function chordLineText(tokens: Tok[], colOf: (t: Tok) => number): string {
  let out = '';
  for (const t of tokens) {
    let col = colOf(t);
    if (out.length > 0) col = Math.max(col, out.length + 1);
    out += ' '.repeat(Math.max(0, col - out.length)) + t.text;
  }
  return out;
}

const TITLE_LIKE = /^\s*\d{1,3}\s*[.)]\s+\S/;
const SECTIONISH = /^\(.*\)$/;

/** Words a reader found → chart lines, top to bottom, with chords over their lyric words. */
export function layoutPage(lines: OcrLine[]): PageLine[] {
  const rows = buildRows(lines);
  const classified = rows.map(classify);

  // Drop faint noise (bleed-through, handwriting): unsure, no chords.
  const kept = classified.filter((c) => {
    if (c.chord) return true;
    const text = c.row.words.map((w) => w.text).join(' ');
    const alnum = text.replace(/[^\p{L}\p{N}]/gu, '').length;
    if (c.conf < 55) return false;
    if (alnum < 4 && c.conf < 85 && !/^\(.*\)$/.test(text)) return false;
    return true;
  });

  const out: PageLine[] = [];
  for (let i = 0; i < kept.length; i++) {
    const c = kept[i];
    if (c.chord) {
      const next = kept[i + 1];
      const lyricBelow =
        next && !next.chord && next.row.y0 - c.row.y1 < Math.max(c.row.height, next.row.height) * 2.2
          ? next
          : undefined;
      const lyricText = lyricBelow ? lyricBelow.row.words.map((w) => w.text).join(' ') : '';
      // A taller numbered line under a chord line is the next song's title, not a lyric.
      const heading = lyricBelow && TITLE_LIKE.test(lyricText) && lyricBelow.row.height >= c.row.height * 1.3;
      const usable = lyricBelow && !SECTIONISH.test(lyricText) && !heading;
      if (usable) {
        const words = lyricBelow.row.words;
        const offsets: number[] = [];
        let len = 0;
        words.forEach((w, k) => { offsets.push(len); len += [...w.text].length + (k < words.length - 1 ? 1 : 0); });
        const avg = median(words.map(charWidth)) || 8;
        const chordsText = chordLineText(c.tokens, (t) => columnFor(t.x0, words, offsets, len, avg));
        out.push({
          text: chordsText + '\n' + lyricText,
          lyric: lyricText,
          hasChords: true,
          chordsOnly: false,
          height: lyricBelow.row.height,
          top: c.row.y0,
        });
        i++;
      } else {
        const avg = median(c.tokens.map((t) => (t.x1 - t.x0) / Math.max(1, t.text.length))) || 8;
        const left = c.tokens[0].x0;
        out.push({
          text: chordLineText(c.tokens, (t) => Math.round((t.x0 - left) / avg)),
          lyric: '',
          hasChords: true,
          chordsOnly: true,
          height: c.row.height,
          top: c.row.y0,
        });
      }
    } else {
      const text = c.row.words.map((w) => w.text).join(' ');
      out.push({ text, lyric: text, hasChords: false, chordsOnly: false, height: c.row.height, top: c.row.y0 });
    }
  }
  return out;
}

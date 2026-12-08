// Turns the words a photo reader found into chart lines: chords sit above the lyric
// words they were printed over. Pure functions, no DOM.
import { canonicalChordName, isChord, parseChord, type Chord } from '../theory/chord';
import { detectKey, isDiatonic } from '../theory/key';
import { readMarks } from './marks';

export interface OcrBox { x0: number; y0: number; x1: number; y1: number }
export interface OcrSymbol { text: string; bbox: OcrBox }
export interface OcrWord { text: string; bbox: OcrBox; confidence: number; symbols?: OcrSymbol[] }
export interface OcrLine { words: OcrWord[] }

/**
 * One chord whose spelling is not certain. `alt` is the other likely reading (F#m for Fam).
 * Slots live inside chord lines so the song's key can settle them later.
 */
export interface ChordSlot {
  name: string;
  /** What the reader printed for this chord. */
  read: string;
  alt?: string;
  /** Show this chord in the "check these" list. */
  flag: boolean;
  /** Decided from the picture (a sharp that was seen); the key may confirm it but not switch it. */
  locked: boolean;
}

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
  /** Chords on this line that the key may still settle. */
  slots?: ChordSlot[];
  /** Rebuilds `text` after a slot changed its name. */
  render?: () => string;
}

const DASHES = /^[-–—]+$/;
const IGNORABLE = /^(\/+|[-–—]+|\(|\)|\|)$/;
const SPECK = /^[^\p{L}\p{N}?'’!”"\-–—/()]+$/u;

interface Fixed { name: string; strong: boolean; /** The other likely reading when the repair was a guess. */ alt?: string }

/** Fix the usual reading mistakes of one chord part. Returns null when it is not a chord. */
function fixPart(part: string, allowWeak: boolean): Fixed | null {
  // So| → Sol, S0l → Sol, D0 → Do
  const p = part.replace(/^So[|!1Il]/, 'Sol').replace(/^S0l/, 'Sol').replace(/^D0/, 'Do');
  if (isChord(p)) return { name: p, strong: true };
  // # read as t, tt, 4t (or i before m); sus4 read as sus5 / suss
  if (allowWeak) {
    const sharp = /^(Do|Re|Mi|Fa|Sol|La|Si)(m?)(?:4t|tt|t|i)$/.exec(p);
    if (sharp) return { name: sharp[1] + sharp[2] + '#', strong: false, alt: sharp[2] ? sharp[1] + 'm7' : undefined };
    const mid = /^(Do|Re|Mi|Fa|Sol|La|Si)[4tiIlá]{1,3}(m.*)$/.exec(p);
    if (mid) {
      const rest = fixPart(mid[1] + mid[2], true);
      if (rest) return { name: mid[1] + '#' + rest.name.slice(mid[1].length), strong: false, alt: rest.name };
    }
    if (p === 'So') return { name: 'Sol', strong: false };
    const sus = /^(.*sus)[s5e]$/.exec(p);
    if (sus && isChord(sus[1] + '4')) return { name: sus[1] + '4', strong: false };
  }
  // a small raised 7 read as one or two punctuation marks or look-alike letters
  // (without the boxes of the letters, a # read as punctuation cannot be told from it: keep that as the other reading)
  const tail = /^(.*?[^\d])((?:[^\w\s]|[lI1yY]){1,2})$/.exec(p);
  if (tail && isChord(tail[1])) {
    const alt = tail[1] + '#';
    if (/^[?'’‘!”"“`´]+$/.test(tail[2])) return { name: tail[1] + '7', strong: true, alt };
    if (allowWeak) return { name: tail[1] + '7', strong: false, alt };
  }
  return null;
}

/** A sharp minor chord of the songbook (F#m, C#m, G#m), in any spelling. */
const sharpMinor = (name: string): boolean => /^(C|F|G)#m/.test(canonicalChordName(name) ?? '');
/** Fam7 → Fa#m7 */
const sharpOf = (name: string): string => name.replace(/^(Do|Fa|Sol)/, '$1#');

/** A chord part that keeps the other readings open when a sharp minor is possible. */
function toPart(read: string, f: Fixed, hidden: boolean): string | ChordSlot {
  if (hidden && f.name.includes('#')) {
    return { name: f.name, read, alt: f.name.replace('#', ''), flag: true, locked: true };
  }
  if (f.alt && (sharpMinor(f.name) || sharpMinor(f.alt))) {
    return { name: f.name, read, alt: f.alt, flag: true, locked: false };
  }
  if (/^(Do|Fa|Sol)m/.test(f.name) && isChord(f.name)) {
    return { name: f.name, read, alt: sharpOf(f.name), flag: false, locked: false };
  }
  return f.name;
}

type Part = string | ChordSlot;
interface ChordToken { parts: Part[]; strong: boolean }
const partText = (p: Part): string => (typeof p === 'string' ? p : p.name);
const tokenText = (c: ChordToken): string => c.parts.map(partText).join('');

/**
 * One whitespace token as chords: "Sol", "(Re7)", "Sol-Do-Sol". Null when any part is not a chord.
 * `symbols` are the character boxes of the whole token, when the reader gave them.
 */
function readToken(tok: string, allowWeak: boolean, symbols?: OcrSymbol[]): ChordToken | null {
  let t = tok;
  const open = /^\(/.test(t) ? '(' : '';
  const close = /\)$/.test(t) ? ')' : '';
  t = t.replace(/^\(/, '').replace(/\)$/, '');
  const dashed = /^[-–—]/.test(t) ? t.match(/^[-–—]+/)![0] : '';
  const dashedEnd = /[-–—]$/.test(t) ? t.match(/[-–—]+$/)![0] : '';
  const core = t.slice(dashed.length, t.length - dashedEnd.length);
  if (!core) return null;
  const parts = core.split(/([-–—]+)/);
  const out: Part[] = [];
  let strong = true;
  let at = open.length + dashed.length;
  for (const p of parts) {
    if (!p) continue;
    const syms = symbols && symbols.length === tok.length ? symbols.slice(at, at + p.length) : undefined;
    at += p.length;
    if (DASHES.test(p)) { out.push(p); continue; }
    const g = syms ? readMarks(syms) : null;
    const f: Fixed | null = g?.sure && isChord(g.text) ? { name: g.text, strong: true } : (g && fixPart(g.text, allowWeak)) || fixPart(p, allowWeak);
    if (!f) return null;
    if (!f.strong) strong = false;
    out.push(toPart(p, f, g?.hidden ?? false));
  }
  return { parts: [open + dashed, ...out, dashedEnd + close].filter((x) => x !== ''), strong };
}

interface Tok {
  /** Pieces of the printed text; slots may still change their name. */
  parts: Part[];
  x0: number; x1: number; chord: boolean; height: number;
}
const tokText = (t: Tok): string => t.parts.map(partText).join('');

/** Join a raised mark that was read as its own word ("Re" "7") to the chord before it. */
function mergeRaised(words: OcrWord[], cw: number): OcrWord[] {
  const out: OcrWord[] = [];
  for (const w of words) {
    const prev = out[out.length - 1];
    if (prev && /^[7?'’!”"|1l]$/.test(w.text) && w.bbox.x0 - prev.bbox.x1 <= cw * 0.8 && isChord(prev.text)) {
      const symbols = prev.symbols && w.symbols ? [...prev.symbols, ...w.symbols] : undefined;
      out[out.length - 1] = { text: prev.text + w.text, bbox: { ...prev.bbox, x1: w.bbox.x1 }, confidence: prev.confidence, ...(symbols ? { symbols } : {}) };
    } else out.push(w);
  }
  return out;
}

const median = (xs: number[]): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** Trimmed text; the character boxes stay only when they spell exactly that text. */
function cleanWord(w: OcrWord): OcrWord {
  const text = w.text.trim();
  const { symbols, ...rest } = w;
  const kept = symbols?.filter((s) => s.text.trim());
  return kept && kept.map((s) => s.text).join('') === text ? { ...rest, text, symbols: kept } : { ...rest, text };
}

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
      c: /^(\/+|[-–—]+)$/.test(w.text) ? 'mark' : IGNORABLE.test(w.text) || SPECK.test(w.text) ? 'drop' : readToken(w.text, allowWeak, w.symbols),
    }));
    // The book writes solfège: a lone English letter among solfège chords is a speck.
    const solfege = all.filter((x) => x.c && typeof x.c === 'object' && SOLFEGE.test(tokenText(x.c))).length;
    return solfege < 2 ? all : all.map((x) => (x.c && typeof x.c === 'object' && !SOLFEGE.test(tokenText(x.c)) ? { ...x, c: 'drop' as const } : x));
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
          parts: typeof c === 'object' && c ? c.parts : [w.text],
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
    out += ' '.repeat(Math.max(0, col - out.length)) + tokText(t);
  }
  return out;
}

/** The slots of a chord line, when it has any. */
function slotsOf(tokens: Tok[], render: () => string): { slots?: ChordSlot[]; render?: () => string } {
  const slots = tokens.flatMap((t) => t.parts.filter((p): p is ChordSlot => typeof p !== 'string'));
  return slots.length ? { slots, render } : {};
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
        const render = () => chordLineText(c.tokens, (t) => columnFor(t.x0, words, offsets, len, avg)) + '\n' + lyricText;
        out.push({
          text: render(),
          ...slotsOf(c.tokens, render),
          lyric: lyricText,
          hasChords: true,
          chordsOnly: false,
          height: lyricBelow.row.height,
          top: c.row.y0,
        });
        i++;
      } else {
        const avg = median(c.tokens.map((t) => (t.x1 - t.x0) / Math.max(1, tokText(t).length))) || 8;
        const left = c.tokens[0].x0;
        const render = () => chordLineText(c.tokens, (t) => Math.round((t.x0 - left) / avg));
        out.push({
          text: render(),
          ...slotsOf(c.tokens, render),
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

const parse = (name: string): Chord | null => parseChord(name);

/**
 * Settles the uncertain chords of one song from its key. Returns what the player should check.
 * A sharp minor (F#m) is preferred over the plain minor (Fm) when only the sharp one fits the key.
 */
export function settleChords(lines: PageLine[]): { chord: string; read: string }[] {
  const slots = lines.flatMap((l) => l.slots ?? []);
  const names: string[] = [];
  for (const l of lines) {
    if (!l.hasChords) continue;
    for (const w of l.text.split('\n')[0].split(/\s+/)) {
      for (const part of w.replace(/[()]/g, '').split(/[-–—]+/)) if (part) names.push(part);
    }
  }
  // Chords still in doubt do not vote on the key.
  for (const s of slots) {
    if (!s.alt || s.locked || !s.flag) continue;
    const k = names.indexOf(s.name);
    if (k >= 0) names.splice(k, 1);
  }
  const firm = names.map(parse).filter((c): c is Chord => !!c);
  let changed = false;
  if (firm.length >= 3) {
    const key = detectKey(firm);
    for (const s of slots) {
      if (!s.alt) continue;
      const here = parse(s.name), other = parse(s.alt);
      if (!here || !other) continue;
      const fits = isDiatonic(here, key), otherFits = isDiatonic(other, key);
      if (!s.locked && !fits && otherFits) {
        [s.name, s.alt] = [s.alt, s.name];
        s.flag = true;
        changed = true;
      } else if (fits && !otherFits) s.flag = false;
    }
  }
  if (changed) for (const l of lines) if (l.slots && l.render) l.text = l.render();
  const seen = new Set<string>();
  const out: { chord: string; read: string }[] = [];
  for (const s of slots) {
    if (!s.flag || s.name === s.read) continue;
    const k = s.name + '|' + s.read;
    if (!seen.has(k)) { seen.add(k); out.push({ chord: s.name, read: s.read }); }
  }
  return out;
}

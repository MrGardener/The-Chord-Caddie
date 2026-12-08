// Plain-text chart → lines. Understands chords-over-lyrics, inline [C]hordPro and {directives}.
import { isChord, canonicalChordName, chordNaming, ChordNaming } from '../theory/chord';
import { colToBeat, lineWidth } from '../nudge';

export interface Placement { chord: string; col: number; beat: number }
export type LineKind = 'lyric' | 'section' | 'text' | 'blank';
export interface Line { id: string; kind: LineKind; text: string; chords: Placement[] }
export interface ParsedChart {
  lines: Line[];
  title?: string;
  artist?: string;
  /** Naming the chart's chords were written in (chords are stored in letters either way). */
  naming?: ChordNaming;
}

const SECTION_WORDS =
  'intro|verse|pre-?chorus|chorus|bridge|outro|solo|interlude|refrain|hook|instrumental|tag|coda|ending|breakdown|post-?chorus|middle 8' +
  // Spanish chart headings
  '|introducci[oó]n|estrofa|verso|pre-?coro|coro|puente|interludio|final|estribillo';
const SECTION_RE = new RegExp(
  `^\\s*[\\[(]?\\s*((?:repeat\\s+)?(?:${SECTION_WORDS})(?:\\s*(?:\\d+|[ivx]+\\b))?(?:\\s*[x×]\\s*\\d+)?)\\s*[\\])]?\\s*:?\\s*$`,
  'i',
);
const BRACKET_RE = /^\s*\[([^\]]+)\]\s*(.*)$/;
const IGNORABLE = /^(\||\/|[-–—]+|%|x\d+|\(x\d+\)|\d+x|N\.?C\.?|\(|\))$/i;
const DIRECTIVE_RE = /^\s*\{\s*([a-z_]+)\s*(?::\s*(.*?))?\s*\}\s*$/i;

export function isSectionHeader(s: string): string | null {
  const m = SECTION_RE.exec(s);
  return m ? cleanSectionName(m[1]) : null;
}

function cleanSectionName(s: string): string {
  return s.replace(/\s+/g, ' ').trim().replace(/^./, (c) => c.toUpperCase());
}

/** Returns chord tokens with their columns if every meaningful token is a chord. */
type Token = { chord: string; col: number };

/** One token as chords: "G", "(G)", or chords joined by dashes like "D--D", "Sol-Do-Sol", "-Re" or "Do-". */
function tokenChords(tok: string, col: number): Token[] | null {
  const open = tok.startsWith('(') ? 1 : 0;
  const bare = tok.replace(/^\(|\)$/g, '');
  const hasDash = /[-–—]/.test(bare);
  // "Do-" is a plain Do (a trailing dash is just a separator); in letters "A-" has always meant Am.
  if (isChord(bare) && !(hasDash && chordNaming(bare) === 'solfege')) return [{ chord: bare, col: col + open }];
  if (!hasDash) return null;
  const out: Token[] = [];
  const re = /[^-–—]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(bare))) {
    const part = m[0].replace(/^\(|\)$/g, '');
    if (!isChord(part)) return null;
    out.push({ chord: part, col: col + open + m.index + (m[0].startsWith('(') ? 1 : 0) });
  }
  return out.length ? out : null;
}

/**
 * Reads a chord line. Text after the chords, set apart by two or more spaces, is kept as a
 * note (e.g. "D--D  segunda vuelta solo un D").
 */
export function chordLine(line: string): { chords: Token[]; note?: string } | null {
  const chords: Token[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    const tok = m[0];
    if (IGNORABLE.test(tok)) continue;
    const found = tokenChords(tok, m.index);
    if (found) { chords.push(...found); continue; }
    const setApart = /\s{2,}$/.test(line.slice(0, m.index));
    return chords.length >= 2 && setApart ? { chords, note: line.slice(m.index).trim() } : null;
  }
  return chords.length ? { chords } : null;
}

/** Chords of a line made only of chords, or null. */
export function chordTokens(line: string): Token[] | null {
  const r = chordLine(line);
  return r && !r.note ? r.chords : null;
}

const TRAILING_REF = /^(.*\S)(?:\s+[\[(]\s*(coro|chorus|estribillo)\s*[\])]|\s{2,}(coro|chorus|estribillo))\s*$/i;

/** "Sing the chorus here": a trailing "(Coro)" on a lyric line becomes its own reference header. */
function splitChorusRef(text: string): { text: string; ref?: string } {
  const m = TRAILING_REF.exec(text);
  if (!m) return { text };
  return { text: m[1].replace(/\s+$/, ''), ref: cleanSectionName(m[2] || m[3]) };
}

function inlineChords(line: string): { text: string; chords: { chord: string; col: number }[] } | null {
  if (!/\[[^\]]+\]/.test(line)) return null;
  const chords: { chord: string; col: number }[] = [];
  let text = '';
  let last = 0;
  const re = /\[([^\]]+)\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (!isChord(m[1])) return null;
    text += line.slice(last, m.index);
    chords.push({ chord: m[1], col: text.length });
    last = m.index + m[0].length;
  }
  text += line.slice(last);
  return { text: text.replace(/\s+$/, ''), chords };
}

export function parseChart(input: string): ParsedChart {
  const raw = input.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
  const lines: Line[] = [];
  let title: string | undefined;
  let artist: string | undefined;
  let solfege = 0;
  let letters = 0;
  const place = (chords: { chord: string; col: number }[], text: string): Placement[] => {
    const w = lineWidth({ text });
    return chords.map((c) => {
      if (chordNaming(c.chord) === 'solfege') solfege++; else letters++;
      return { chord: canonicalChordName(c.chord) ?? c.chord, col: c.col, beat: colToBeat(c.col, w) };
    });
  };
  const push = (kind: LineKind, text: string, chords: Placement[] = []) =>
    lines.push({ id: `l${lines.length}`, kind, text, chords });
  /** A lyric line, with a trailing "(Coro)" turned into a reference header right after it. */
  const pushLyric = (text: string, chords: Placement[] = []) => {
    const r = splitChorusRef(text);
    if (!r.ref || !r.text) { push('lyric', text, chords); return; }
    push('lyric', r.text, chords);
    push('section', r.ref);
    // Words after a reference must not count as the chorus body: keep a blank gap.
    const next = raw[i + 1];
    if (next !== undefined && next.trim() !== '') push('blank', '');
  };

  let i = 0;
  for (; i < raw.length; i++) {
    const line = raw[i].replace(/\s+$/, '');

    if (line.trim() === '') {
      // collapse runs of blank lines
      if (lines.length && lines[lines.length - 1].kind !== 'blank') push('blank', '');
      continue;
    }

    const dir = DIRECTIVE_RE.exec(line);
    if (dir) {
      const [, name, value = ''] = dir;
      const n = name.toLowerCase();
      if (n === 'title' || n === 't') title = value;
      else if (n === 'artist' || n === 'subtitle' || n === 'st') artist = value;
      else if (/^(start_of_|so)/.test(n)) {
        const kind = n.replace(/^start_of_|^so/, '');
        const label = value || { c: 'Chorus', v: 'Verse', b: 'Bridge', chorus: 'Chorus', verse: 'Verse', bridge: 'Bridge' }[kind] || '';
        if (label) push('section', cleanSectionName(label));
      } else if (n === 'chorus') push('section', 'Chorus');
      else if (n === 'comment' || n === 'c' || n === 'ci') {
        const sec = isSectionHeader(value);
        push(sec ? 'section' : 'text', sec ?? value);
      }
      continue;
    }

    const sec = isSectionHeader(line);
    if (sec) { push('section', sec); continue; }

    // A numbered title opening the chart ("1. Cuán Grande Es Él").
    const numbered = !lines.length && !title ? /^\s*\d{1,3}\s*[.)]\s+(\S.*)$/.exec(line) : null;
    if (numbered && !chordLine(line)) { title = numbered[1].trim(); continue; }

    const br = BRACKET_RE.exec(line);
    if (br && !isChord(br[1])) {
      const rest = br[2];
      const restChords = rest ? chordTokens(rest) : null;
      if (!rest || restChords) {
        push('section', cleanSectionName(br[1]));
        if (restChords) push('lyric', '', place(restChords.map((c) => ({ ...c, col: c.col })), ''));
        continue;
      }
    }

    const cl = chordLine(line);
    if (cl) {
      const tokens = cl.chords;
      if (cl.note) push('text', cl.note);
      const next = raw[i + 1]?.replace(/\t/g, '    ').replace(/\s+$/, '');
      const nextIsLyric =
        next !== undefined && next.trim() !== '' && !chordLine(next) && !isSectionHeader(next) &&
        !DIRECTIVE_RE.test(next) && !(BRACKET_RE.test(next) && !inlineChords(next));
      if (nextIsLyric) {
        pushLyric(next!, place(tokens, next!));
        i++;
      } else {
        push('lyric', '', place(tokens, ''));
      }
      continue;
    }

    const inline = inlineChords(line);
    if (inline) { pushLyric(inline.text, place(inline.chords, inline.text)); continue; }

    pushLyric(line);
  }
  while (lines.length && lines[lines.length - 1].kind === 'blank') lines.pop();
  while (lines.length && lines[0].kind === 'blank') lines.shift();
  lines.forEach((l, i) => (l.id = `l${i}`));
  return { lines, title, artist, naming: solfege > letters ? 'solfege' : 'letters' };
}

export function allChordNames(lines: Line[]): string[] {
  return lines.flatMap((l) => l.chords.map((c) => c.chord));
}

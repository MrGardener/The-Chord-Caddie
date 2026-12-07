// Plain-text chart → lines. Understands chords-over-lyrics, inline [C]hordPro and {directives}.
import { isChord } from '../theory/chord';
import { colToBeat, lineWidth } from '../nudge';

export interface Placement { chord: string; col: number; beat: number }
export type LineKind = 'lyric' | 'section' | 'text' | 'blank';
export interface Line { id: string; kind: LineKind; text: string; chords: Placement[] }
export interface ParsedChart { lines: Line[]; title?: string; artist?: string }

const SECTION_WORDS =
  'intro|verse|pre-?chorus|chorus|bridge|outro|solo|interlude|refrain|hook|instrumental|tag|coda|ending|breakdown|post-?chorus|middle 8';
const SECTION_RE = new RegExp(
  `^\\s*[\\[(]?\\s*((?:repeat\\s+)?(?:${SECTION_WORDS})(?:\\s*\\d+)?(?:\\s*[x×]\\s*\\d+)?)\\s*[\\])]?\\s*:?\\s*$`,
  'i',
);
const BRACKET_RE = /^\s*\[([^\]]+)\]\s*(.*)$/;
const IGNORABLE = /^(\||\/|-+|%|x\d+|\(x\d+\)|\d+x|N\.?C\.?|\(|\))$/i;
const DIRECTIVE_RE = /^\s*\{\s*([a-z_]+)\s*(?::\s*(.*?))?\s*\}\s*$/i;

export function isSectionHeader(s: string): string | null {
  const m = SECTION_RE.exec(s);
  return m ? cleanSectionName(m[1]) : null;
}

function cleanSectionName(s: string): string {
  return s.replace(/\s+/g, ' ').trim().replace(/^./, (c) => c.toUpperCase());
}

/** Returns chord tokens with their columns if every meaningful token is a chord. */
export function chordTokens(line: string): { chord: string; col: number }[] | null {
  const out: { chord: string; col: number }[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  let other = 0;
  while ((m = re.exec(line))) {
    const tok = m[0];
    if (IGNORABLE.test(tok)) continue;
    const bare = tok.replace(/^\(|\)$/g, '');
    if (isChord(bare)) out.push({ chord: bare, col: m.index + (tok.startsWith('(') ? 1 : 0) });
    else other++;
  }
  return out.length > 0 && other === 0 ? out : null;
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

function place(chords: { chord: string; col: number }[], text: string): Placement[] {
  const w = lineWidth({ text });
  return chords.map((c) => ({ ...c, beat: colToBeat(c.col, w) }));
}

export function parseChart(input: string): ParsedChart {
  const raw = input.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
  const lines: Line[] = [];
  let title: string | undefined;
  let artist: string | undefined;
  const push = (kind: LineKind, text: string, chords: Placement[] = []) =>
    lines.push({ id: `l${lines.length}`, kind, text, chords });

  for (let i = 0; i < raw.length; i++) {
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

    const tokens = chordTokens(line);
    if (tokens) {
      const next = raw[i + 1]?.replace(/\t/g, '    ').replace(/\s+$/, '');
      const nextIsLyric =
        next !== undefined && next.trim() !== '' && !chordTokens(next) && !isSectionHeader(next) &&
        !DIRECTIVE_RE.test(next) && !(BRACKET_RE.test(next) && !inlineChords(next));
      if (nextIsLyric) {
        push('lyric', next!, place(tokens, next!));
        i++;
      } else {
        push('lyric', '', place(tokens, ''));
      }
      continue;
    }

    const inline = inlineChords(line);
    if (inline) { push('lyric', inline.text, place(inline.chords, inline.text)); continue; }

    push('lyric', line);
  }
  while (lines.length && lines[lines.length - 1].kind === 'blank') lines.pop();
  while (lines.length && lines[0].kind === 'blank') lines.shift();
  lines.forEach((l, i) => (l.id = `l${i}`));
  return { lines, title, artist };
}

export function allChordNames(lines: Line[]): string[] {
  return lines.flatMap((l) => l.chords.map((c) => c.chord));
}

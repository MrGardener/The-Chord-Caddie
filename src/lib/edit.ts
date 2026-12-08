// Fixing a saved song: rename, delete or add chords, or edit the whole chart as text.
import type { Line, Placement } from './parse/chart';
import { chordNameAs, ChordNaming } from './theory/chord';
import { colToBeat, layoutRow, lineWidth } from './nudge';

const withChords = (line: Line, chords: Placement[]): Line => ({ ...line, chords });

export function renameChord(line: Line, index: number, name: string): Line {
  return withChords(line, line.chords.map((c, i) => (i === index ? { ...c, chord: name } : c)));
}

export function deleteChord(line: Line, index: number): Line {
  return withChords(line, line.chords.filter((_, i) => i !== index));
}

/** Add a chord at a character column; a chord already at that column is replaced. */
export function addChord(line: Line, col: number, name: string): Line {
  const at = Math.max(0, Math.round(col));
  const placed: Placement = { chord: name, col: at, beat: colToBeat(at, lineWidth(line)) };
  const rest = line.chords.filter((c) => c.col !== at);
  const chords = [...rest, placed].sort((a, b) => a.col - b.col);
  // Keep beats in order too, so beat-grid moves keep working.
  for (let i = 1; i < chords.length; i++) {
    if (chords[i].beat <= chords[i - 1].beat) chords[i] = { ...chords[i], beat: chords[i - 1].beat + 1 };
  }
  return { ...line, kind: 'lyric', chords };
}

/** The song as plain text: [Section] headers and chords above lyrics, as saved (original key). */
export function songToText(lines: Line[], naming: ChordNaming = 'letters'): string {
  const out: string[] = [];
  for (const l of lines) {
    if (l.kind === 'blank') out.push('');
    else if (l.kind === 'section') out.push(`[${l.text}]`);
    else if (l.kind === 'text') out.push(l.text);
    else {
      if (l.chords.length) {
        const cols = layoutRow(l.chords.map((c) => ({ name: chordNameAs(c.chord, naming), col: c.col })));
        let row = '';
        l.chords.forEach((c, i) => { row = row.padEnd(cols[i]) + chordNameAs(c.chord, naming); });
        out.push(row);
      }
      if (l.text) out.push(l.text);
    }
  }
  return out.join('\n');
}

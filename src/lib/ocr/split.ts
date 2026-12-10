// Splits the lines of one or more photographed pages into separate songs.
import { isChord } from '../theory/chord';
import type { PageLine } from './layout';
import { layoutPage, settleChords, type OcrLine } from './layout';

/** A chord the reader was not sure of: what the chart now says and what the reader printed. */
export interface ChordCheck { chord: string; read: string }

export interface FoundSong { title: string; text: string; number?: number; checks?: ChordCheck[] }

const NUMBERED = /^\s*\d{1,3}\s*[.)]\s+\S/;
const NUMBER_PREFIX = /^\s*\d{1,3}\s*[.)]\s*/;
const NUMBER_VALUE = /^\s*(\d{1,3})\s*[.)]/;

const median = (xs: number[]): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** The title of a line that starts a song (and its songbook number, if it has one), or null. */
function titleOf(l: PageLine, bodyHeight: number): { title: string; number?: number } | null {
  if (l.hasChords) return null;
  const clean = (s: string) => {
    const words = s.replace(NUMBER_PREFIX, '').split(/\s+/).filter(Boolean);
    // Specks the reader picked up after the title: lone marks, digits, or a short run of capitals.
    while (words.length > 1 && /^([^\p{L}]+|\p{L}|\p{Lu}{2,4})$/u.test(words[words.length - 1])) words.pop();
    return words.join(' ').replace(/[\s.,;:·•]+$/, '');
  };
  if (NUMBERED.test(l.lyric)) {
    const title = clean(l.lyric);
    return title ? { title, number: Number(NUMBER_VALUE.exec(l.lyric)![1]) } : null;
  }
  const words = l.lyric.split(/\s+/).filter(Boolean);
  const tall =
    bodyHeight > 0 &&
    l.height >= bodyHeight * 1.3 &&
    !/\(coro\)/i.test(l.lyric) &&
    !words.some((w) => isChord(w)) &&
    words.filter((w) => w.length >= 3).length >= Math.ceil(words.length / 2);
  if (tall && words.length >= 1 && words.length <= 6 && !/[,;.]/.test(l.lyric) && !/^\(.*\)$/.test(l.lyric)) {
    const title = clean(l.lyric);
    return title ? { title } : null;
  }
  return null;
}

/** A song found in a book: where it starts and where it ends (1-based photo numbers). */
export interface BookSong extends FoundSong { page: number; lastPage: number }

/** Numbers missing between two songs that follow each other in the book. */
export interface NumberGap {
  /** The numbered songs on each side of the hole. */
  from: number;
  to: number;
  missing: number[];
  /** Page where the earlier song ends, and page where the later one starts. */
  afterPage: number;
  beforePage: number;
}

/** Longest run of missing numbers still taken as "a page is missing" (more is likely a misread number). */
const MAX_GAP = 40;

/**
 * Pages (each a list of reader lines, in book order) → songs with their pages.
 * Text before a page's first title continues the previous song, even across pages.
 */
export function splitBook(pages: PageLine[][]): BookSong[] {
  const body = median(pages.flat().filter((l) => !l.hasChords || l.hasChords && !l.chordsOnly).map((l) => l.height));
  const songs: { title: string; number?: number; lines: PageLine[]; page: number; lastPage: number }[] = [];
  pages.forEach((page, pi) => {
    for (const l of page) {
      const found = titleOf(l, body);
      if (found) { songs.push({ ...found, lines: [], page: pi + 1, lastPage: pi + 1 }); continue; }
      if (!songs.length) songs.push({ title: 'Untitled song', lines: [], page: pi + 1, lastPage: pi + 1 });
      const last = songs[songs.length - 1];
      last.lines.push(l);
      last.lastPage = pi + 1;
    }
  });
  return songs
    .map((s) => {
      // The song's key settles sharp or plain minors the reader could not tell apart.
      const checks = settleChords(s.lines);
      return {
        title: s.title,
        text: s.lines.map((l) => l.text).join('\n').trim(),
        page: s.page,
        lastPage: s.lastPage,
        ...(s.number !== undefined ? { number: s.number } : {}),
        ...(checks.length ? { checks } : {}),
      };
    })
    .filter((s) => s.text || s.title !== 'Untitled song');
}

/** Pages (each a list of reader lines) → songs. */
export function splitPages(pages: PageLine[][]): FoundSong[] {
  return splitBook(pages).map(({ page: _page, lastPage: _last, ...song }) => song);
}

/** Holes in the songbook numbering (12 then 14): the numbers that seem to be missing and where to look. */
export function numberGaps(songs: BookSong[]): NumberGap[] {
  const numbered = songs.filter((s) => s.number !== undefined);
  const out: NumberGap[] = [];
  for (let i = 1; i < numbered.length; i++) {
    const a = numbered[i - 1], b = numbered[i];
    const hole = b.number! - a.number! - 1;
    if (hole < 1 || hole > MAX_GAP) continue;
    out.push({
      from: a.number!,
      to: b.number!,
      missing: Array.from({ length: hole }, (_, k) => a.number! + 1 + k),
      afterPage: a.lastPage,
      beforePage: b.page,
    });
  }
  return out;
}

/** "Song 13 seems to be missing — check page 5." */
export function gapMessage(g: NumberGap): string {
  const m = g.missing;
  const what =
    m.length === 1 ? `Song ${m[0]} seems` : m.length === 2 ? `Songs ${m[0]} and ${m[1]} seem` : `Songs ${m[0]} to ${m[m.length - 1]} seem`;
  const where =
    g.afterPage === g.beforePage ? `page ${g.beforePage}` :
    g.beforePage === g.afterPage + 1 ? `pages ${g.afterPage} and ${g.beforePage}` :
    `pages ${g.afterPage} to ${g.beforePage}`;
  return `${what} to be missing — check ${where}`;
}

/** Convenience: reader lines of each photo → songs. */
export function songsFromOcr(photos: OcrLine[][]): FoundSong[] {
  return splitPages(photos.map(layoutPage));
}

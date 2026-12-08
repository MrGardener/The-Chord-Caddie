// Splits the lines of one or more photographed pages into separate songs.
import { isChord } from '../theory/chord';
import type { PageLine } from './layout';
import { layoutPage, type OcrLine } from './layout';

export interface FoundSong { title: string; text: string }

const NUMBERED = /^\s*\d{1,3}\s*[.)]\s+\S/;
const NUMBER_PREFIX = /^\s*\d{1,3}\s*[.)]\s*/;

const median = (xs: number[]): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** The title of a line that starts a song, or null. */
function titleOf(l: PageLine, bodyHeight: number): string | null {
  if (l.hasChords) return null;
  const clean = (s: string) => {
    const words = s.replace(NUMBER_PREFIX, '').split(/\s+/).filter(Boolean);
    // Specks the reader picked up after the title: lone marks, digits, or a short run of capitals.
    while (words.length > 1 && /^([^\p{L}]+|\p{L}|\p{Lu}{2,4})$/u.test(words[words.length - 1])) words.pop();
    return words.join(' ').replace(/[\s.,;:·•]+$/, '');
  };
  if (NUMBERED.test(l.lyric)) return clean(l.lyric) || null;
  const words = l.lyric.split(/\s+/).filter(Boolean);
  const tall =
    bodyHeight > 0 &&
    l.height >= bodyHeight * 1.3 &&
    !/\(coro\)/i.test(l.lyric) &&
    !words.some((w) => isChord(w)) &&
    words.filter((w) => w.length >= 3).length >= Math.ceil(words.length / 2);
  if (tall && words.length >= 1 && words.length <= 6 && !/[,;.]/.test(l.lyric) && !/^\(.*\)$/.test(l.lyric)) return clean(l.lyric);
  return null;
}

/** Pages (each a list of reader lines) → songs. Text before a page's first title continues the previous song. */
export function splitPages(pages: PageLine[][]): FoundSong[] {
  const body = median(pages.flat().filter((l) => !l.hasChords || l.hasChords && !l.chordsOnly).map((l) => l.height));
  const songs: { title: string; lines: string[] }[] = [];
  for (const page of pages) {
    for (const l of page) {
      const title = titleOf(l, body);
      if (title) { songs.push({ title, lines: [] }); continue; }
      if (!songs.length) songs.push({ title: 'Untitled song', lines: [] });
      songs[songs.length - 1].lines.push(l.text);
    }
  }
  return songs
    .map((s) => ({ title: s.title, text: s.lines.join('\n').trim() }))
    .filter((s) => s.text || s.title !== 'Untitled song');
}

/** Convenience: reader lines of each photo → songs. */
export function songsFromOcr(photos: OcrLine[][]): FoundSong[] {
  return splitPages(photos.map(layoutPage));
}

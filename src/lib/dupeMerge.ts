import type { Song } from './song';

/**
 * "Replace the old one": the new import's text (title, artist, source, chart) wins, but the saved song
 * keeps its id (so setlists and anything pointing at it still work), its creation date and its
 * preferences (key, strumming, labels and so on). Any other field the new import leaves empty is kept.
 */
export function replaceSong(old: Song, fresh: Song): Song {
  const merged: Record<string, unknown> = { ...fresh };
  for (const [k, v] of Object.entries(old)) if (merged[k] === undefined) merged[k] = v;
  return { ...(merged as unknown as Song), id: old.id, createdAt: old.createdAt, prefs: old.prefs, updatedAt: Date.now() };
}

/** The first few lines of a song as plain text, for side-by-side previews. */
export function previewLines(song: Song, count = 4): string[] {
  const lyrics = song.lines.filter((l) => l.kind === 'lyric' && l.text.trim()).map((l) => l.text.trim());
  if (lyrics.length) return lyrics.slice(0, count);
  const chords = song.lines.flatMap((l) => l.chords.map((c) => c.chord));
  return chords.length ? [chords.slice(0, 12).join(' ')] : [];
}

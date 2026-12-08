// Setlists: ordered lists of songs played one after another. A song may appear more than once.

export interface Setlist {
  id: string;
  name: string;
  /** Song ids in playing order. */
  songIds: string[];
  createdAt: number;
  updatedAt: number;
  /** Optional day, as YYYY-MM-DD (for example Sunday's service). */
  date?: string;
  note?: string;
}

export function newSetlist(name = 'New setlist', now = Date.now()): Setlist {
  return { id: crypto.randomUUID(), name: name.trim() || 'New setlist', songIds: [], createdAt: now, updatedAt: now };
}

const touch = (l: Setlist, songIds: string[], now: number): Setlist => ({ ...l, songIds, updatedAt: now });

export function addSongs(l: Setlist, ids: string[], now = Date.now()): Setlist {
  return ids.length ? touch(l, [...l.songIds, ...ids], now) : l;
}

export function removeAt(l: Setlist, index: number, now = Date.now()): Setlist {
  if (index < 0 || index >= l.songIds.length) return l;
  return touch(l, l.songIds.filter((_, i) => i !== index), now);
}

function swap(l: Setlist, a: number, b: number, now: number): Setlist {
  if (a < 0 || b < 0 || a >= l.songIds.length || b >= l.songIds.length) return l;
  const ids = [...l.songIds];
  [ids[a], ids[b]] = [ids[b], ids[a]];
  return touch(l, ids, now);
}

export const moveUp = (l: Setlist, index: number, now = Date.now()): Setlist => swap(l, index, index - 1, now);
export const moveDown = (l: Setlist, index: number, now = Date.now()): Setlist => swap(l, index, index + 1, now);

export function duplicateSetlist(l: Setlist, now = Date.now()): Setlist {
  return { ...l, id: crypto.randomUUID(), name: `${l.name} (copy)`, songIds: [...l.songIds], createdAt: now, updatedAt: now };
}

/** Index of the next song, or null at the end. */
export const nextIndex = (length: number, index: number): number | null => (index + 1 < length ? index + 1 : null);
/** Index of the previous song, or null at the start. */
export const prevIndex = (_length: number, index: number): number | null => (index > 0 ? index - 1 : null);

/** Takes a deleted song out of every setlist; returns only the setlists that changed. */
export function withoutSong(lists: Setlist[], songId: string, now = Date.now()): Setlist[] {
  return lists
    .filter((l) => l.songIds.includes(songId))
    .map((l) => touch(l, l.songIds.filter((id) => id !== songId), now));
}

/** Newest first by date (when set), then by last change. */
export function sortSetlists(lists: Setlist[]): Setlist[] {
  return [...lists].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.updatedAt - a.updatedAt);
}

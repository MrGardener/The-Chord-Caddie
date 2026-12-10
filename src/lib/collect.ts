// The collect queue: songs gathered from chord sites, kept until the owner reviews and saves them.
// Each song is its own entry in the settings store (key `collect:<id>`), so the page opened by the
// bookmark and the app tab already open never overwrite each other, and no database upgrade is needed.
import { db } from './db';
import { Handoff, importHandoff } from './handoff';
import { allChordNames } from './parse/chart';
import type { ImportResult } from './parse/importer';

const PREFIX = 'collect:';

export interface QueuedSong {
  id: string;
  title: string;
  artist: string;
  /** Address of the page it came from. */
  url?: string;
  site?: string;
  chordCount: number;
  addedAt: number;
  result: ImportResult;
}

/** Small stable hash (FNV-1a) of the chart text, whitespace ignored. */
export function contentHash(text: string): string {
  let h = 0x811c9dc5;
  const t = text.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

export function siteOf(url?: string): string | undefined {
  try { return url ? new URL(url).hostname.replace(/^www\./, '') : undefined; } catch { return undefined; }
}

/** Same page and same chart text give the same id, so sending a song twice adds it once. */
export function queueId(h: Handoff): string {
  return `${contentHash(h.url ?? '')}-${contentHash(h.candidates.join('\n'))}`;
}

export function queuedFrom(h: Handoff): QueuedSong {
  const result = importHandoff(h);
  return {
    id: queueId(h),
    title: result.title ?? '',
    artist: result.artist ?? '',
    url: h.url,
    site: siteOf(h.url),
    chordCount: new Set(allChordNames(result.lines)).size,
    addedAt: Date.now(),
    result,
  };
}

export async function listQueue(): Promise<QueuedSong[]> {
  const all = await db.settingsWithPrefix<QueuedSong>(PREFIX);
  return all.sort((a, b) => a.addedAt - b.addedAt);
}

/** Adds a song unless it is already queued. Throws the importer's message when no chart is found. */
export async function addToQueue(h: Handoff): Promise<{ added: boolean; count: number }> {
  if (!h.candidates.length) throw new Error('Only a link was shared. Open the song page and use the Collect to Chord Caddie button.');
  const item = queuedFrom(h);
  const existing = await listQueue();
  const added = !existing.some((x) => x.id === item.id);
  if (added) await db.setSetting(PREFIX + item.id, item);
  return { added, count: existing.length + (added ? 1 : 0) };
}

export async function updateQueued(id: string, patch: Partial<Pick<QueuedSong, 'title' | 'artist'>>): Promise<void> {
  const cur = (await db.settingsWithPrefix<QueuedSong>(PREFIX)).find((x) => x.id === id);
  if (cur) await db.setSetting(PREFIX + id, { ...cur, ...patch });
}

export const removeQueued = (id: string) => db.deleteSetting(PREFIX + id);

export async function clearQueue(ids?: string[]): Promise<void> {
  for (const id of ids ?? (await listQueue()).map((x) => x.id)) await removeQueued(id);
}

export const queueMessage = (count: number, added: boolean) =>
  `${added ? 'Added to your queue' : 'Already in your queue'} (${count} ${count === 1 ? 'song' : 'songs'})`;

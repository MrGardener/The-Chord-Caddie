// Minimal IndexedDB wrapper: `songs`, `setlists` and a key/value `settings` store.
import type { Song } from './song';
import type { Setlist } from './setlist';

const DB_NAME = 'chord-caddie';
const VERSION = 2; // 2: added the `setlists` store
let dbPromise: Promise<IDBDatabase> | null = null;

export type DbWait = 'blocked' | 'slow';
const waitListeners = new Set<(w: DbWait | null) => void>();
/** Tells the screen when opening the database is held up (`blocked`: another copy is open; `slow`: no answer yet). */
export function onDbWait(fn: (w: DbWait | null) => void): () => void {
  waitListeners.add(fn);
  return () => { waitListeners.delete(fn); };
}
const tell = (w: DbWait | null) => waitListeners.forEach((fn) => fn(w));
const SLOW_MS = 8000;

/** Opens the database. `onBlocked` fires if an older open copy of the app is holding up the upgrade; the open then finishes on its own once it closes. */
export function openDb(onBlocked?: () => void): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    let blocked = false;
    const timer = setTimeout(() => { if (!blocked) tell('slow'); }, SLOW_MS);
    req.onblocked = () => { blocked = true; clearTimeout(timer); onBlocked?.(); tell('blocked'); };
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('songs')) db.createObjectStore('songs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('setlists')) db.createObjectStore('setlists', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
    };
    req.onsuccess = () => {
      clearTimeout(timer);
      tell(null);
      // Let a newer copy of the app (another tab) upgrade the database.
      req.result.onversionchange = () => { req.result.close(); dbPromise = null; };
      resolve(req.result);
    };
    req.onerror = () => { clearTimeout(timer); reject(req.error); };
  });
  return dbPromise;
}

async function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(store, mode).objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const db = {
  allSongs: () => run<Song[]>('songs', 'readonly', (s) => s.getAll()),
  getSong: (id: string) => run<Song | undefined>('songs', 'readonly', (s) => s.get(id)),
  putSong: (song: Song) => run('songs', 'readwrite', (s) => s.put(song)).then(() => song),
  deleteSong: (id: string) => run('songs', 'readwrite', (s) => s.delete(id)).then(() => undefined),
  allSetlists: () => run<Setlist[]>('setlists', 'readonly', (s) => s.getAll()),
  putSetlist: (l: Setlist) => run('setlists', 'readwrite', (s) => s.put(l)).then(() => l),
  deleteSetlist: (id: string) => run('setlists', 'readwrite', (s) => s.delete(id)).then(() => undefined),
  getSetting: <T>(key: string) => run<T | undefined>('settings', 'readonly', (s) => s.get(key)),
  setSetting: <T>(key: string, value: T) => run('settings', 'readwrite', (s) => s.put(value, key)).then(() => value),
  deleteSetting: (key: string) => run('settings', 'readwrite', (s) => s.delete(key)).then(() => undefined),
  /** Every settings entry whose key starts with `prefix` (one entry per item, so two open copies never overwrite each other). */
  settingsWithPrefix: <T>(prefix: string) => run<T[]>('settings', 'readonly', (s) => s.getAll(IDBKeyRange.bound(prefix, prefix + '\uffff'))),
};

/** Ask the browser not to evict saved songs. */
export function requestPersistence(): void {
  navigator.storage?.persist?.().catch(() => undefined);
}

// Minimal IndexedDB wrapper: a `songs` store and a key/value `settings` store.
import type { Song } from './song';

const DB_NAME = 'chord-caddie';
const VERSION = 1;
let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('songs')) db.createObjectStore('songs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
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
  getSetting: <T>(key: string) => run<T | undefined>('settings', 'readonly', (s) => s.get(key)),
  setSetting: <T>(key: string, value: T) => run('settings', 'readwrite', (s) => s.put(value, key)).then(() => value),
};

/** Ask the browser not to evict saved songs. */
export function requestPersistence(): void {
  navigator.storage?.persist?.().catch(() => undefined);
}

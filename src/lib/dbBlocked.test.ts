import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';

describe('opening the database while an old copy is open', () => {
  it('reports blocked, then finishes once the old copy closes', async () => {
    // An older copy of the app: version 1, and it ignores version-change requests.
    const old = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('chord-caddie', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('songs', { keyPath: 'id' });
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const { openDb } = await import('./db');
    const onBlocked = vi.fn();
    let done = false;
    const opening = openDb(onBlocked).then((d) => { done = true; return d; });
    await vi.waitFor(() => expect(onBlocked).toHaveBeenCalled());
    expect(done).toBe(false);
    old.close();
    const db = await opening;
    expect(db.version).toBe(2);
    expect([...db.objectStoreNames]).toContain('setlists');
  });
});

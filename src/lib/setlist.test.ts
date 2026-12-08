import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addSongs, duplicateSetlist, moveDown, moveUp, newSetlist, nextIndex, prevIndex, removeAt, sortSetlists, withoutSong } from './setlist';

const base = () => addSongs(newSetlist('Sunday', 1), ['a', 'b', 'c'], 2);

describe('setlist helpers', () => {
  it('adds songs in order and allows repeats', () => {
    const l = addSongs(base(), ['a'], 3);
    expect(l.songIds).toEqual(['a', 'b', 'c', 'a']);
    expect(l.updatedAt).toBe(3);
  });

  it('removes by position, not by id', () => {
    const l = removeAt(addSongs(base(), ['a']), 0);
    expect(l.songIds).toEqual(['b', 'c', 'a']);
    expect(removeAt(l, 9)).toBe(l);
  });

  it('moves up and down, and stops at the ends', () => {
    expect(moveUp(base(), 2).songIds).toEqual(['a', 'c', 'b']);
    expect(moveDown(base(), 0).songIds).toEqual(['b', 'a', 'c']);
    const l = base();
    expect(moveUp(l, 0)).toBe(l);
    expect(moveDown(l, 2)).toBe(l);
  });

  it('duplicates with a new id and its own song list', () => {
    const l = base();
    const d = duplicateSetlist(l, 9);
    expect(d.id).not.toBe(l.id);
    expect(d.name).toBe('Sunday (copy)');
    expect(d.songIds).toEqual(l.songIds);
    expect(d.songIds).not.toBe(l.songIds);
  });

  it('finds the next and previous song', () => {
    expect(nextIndex(3, 0)).toBe(1);
    expect(nextIndex(3, 2)).toBeNull();
    expect(prevIndex(3, 0)).toBeNull();
    expect(prevIndex(3, 2)).toBe(1);
  });

  it('takes a deleted song out of every setlist that has it', () => {
    const other = addSongs(newSetlist('Other'), ['z']);
    const out = withoutSong([addSongs(base(), ['b']), other], 'b');
    expect(out).toHaveLength(1);
    expect(out[0].songIds).toEqual(['a', 'c']);
  });

  it('sorts by date then recent change', () => {
    const a = { ...base(), id: 'a', date: '2026-01-01' };
    const b = { ...base(), id: 'b', date: '2026-02-01' };
    const c = { ...base(), id: 'c', updatedAt: 99 };
    expect(sortSetlists([a, c, b]).map((x) => x.id)).toEqual(['b', 'a', 'c']);
  });
});

describe('database upgrade', () => {
  beforeEach(() => { vi.resetModules(); });

  it('keeps songs and settings from the old version and adds setlists', async () => {
    // Build a version 1 database the way the old app did.
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('chord-caddie', 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('songs', { keyPath: 'id' });
        req.result.createObjectStore('settings');
      };
      req.onsuccess = () => {
        const d = req.result;
        const tx = d.transaction(['songs', 'settings'], 'readwrite');
        tx.objectStore('songs').put({ id: 's1', title: 'Old song' });
        tx.objectStore('settings').put({ speed: 40 }, 'settings');
        tx.oncomplete = () => { d.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });

    const { db } = await import('./db');
    expect((await db.allSongs()).map((s) => s.title)).toEqual(['Old song']);
    expect(await db.getSetting('settings')).toEqual({ speed: 40 });
    expect(await db.allSetlists()).toEqual([]);

    const l = addSongs(newSetlist('Practice'), ['s1']);
    await db.putSetlist(l);
    expect(await db.allSetlists()).toEqual([l]);
    await db.deleteSetlist(l.id);
    expect(await db.allSetlists()).toEqual([]);
  });
});

import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { addToQueue, clearQueue, listQueue, removeQueued, updateQueued, queueMessage } from './collect';

const chart = (word: string) => `G       D\n${word} my friend\nC       G\nSing along`;
const send = (word: string, url = 'https://chords.example/song-1') => ({ url, title: `${word} by The Band`, candidates: [chart(word)] });

describe('collect queue', () => {
  it('adds songs, ignores the same song sent twice, and keeps different ones', async () => {
    await clearQueue();
    expect((await addToQueue(send('Hello'))).count).toBe(1);
    const again = await addToQueue(send('Hello'));
    expect(again).toEqual({ added: false, count: 1 });
    expect((await addToQueue(send('Goodbye', 'https://chords.example/song-2'))).count).toBe(2);
    // Same page, different text is a different song.
    expect((await addToQueue(send('Welcome'))).count).toBe(3);
    const q = await listQueue();
    expect(q.map((x) => x.site)).toEqual(['chords.example', 'chords.example', 'chords.example']);
    expect(q[0].chordCount).toBe(3);
    expect(queueMessage(5, true)).toBe('Added to your queue (5 songs)');
  });

  it('survives a reload, and supports edit, remove and clear', async () => {
    await clearQueue();
    await addToQueue(send('Hello'));
    await addToQueue(send('Goodbye', 'https://chords.example/b'));
    // A fresh read from the database is what an app restart sees.
    const [a, b] = await listQueue();
    await updateQueued(a.id, { title: 'Fixed title', artist: 'Someone' });
    expect((await listQueue())[0]).toMatchObject({ title: 'Fixed title', artist: 'Someone' });
    await removeQueued(b.id);
    expect(await listQueue()).toHaveLength(1);
    await clearQueue();
    expect(await listQueue()).toHaveLength(0);
  });

  it('refuses a bare link', async () => {
    await expect(addToQueue({ url: 'https://x.y/z', candidates: [] })).rejects.toThrow(/link/i);
  });
});

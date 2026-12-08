// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { Setlists } from './Setlists';
import { Setlist, addSongs, newSetlist } from '../lib/setlist';
import type { Song } from '../lib/song';

afterEach(cleanup);

const song = (id: string, title: string) => ({ id, title, artist: '', lines: [], tags: [], prefs: {}, createdAt: 0, updatedAt: 0 }) as unknown as Song;
const songs = [song('a', 'Alpha'), song('b', 'Beta'), song('c', 'Gamma')];

function Harness({ initial, onPlay = vi.fn() }: { initial: Setlist[]; onPlay?: (id: string, i: number) => void }) {
  const [lists, setLists] = useState(initial);
  return (
    <Setlists
      songs={songs}
      setlists={lists}
      onChange={(l) => setLists((all) => [...all.filter((x) => x.id !== l.id), l])}
      onDelete={(id) => setLists((all) => all.filter((x) => x.id !== id))}
      onPlay={onPlay}
    />
  );
}

const order = () => within(screen.getByLabelText('Songs in this setlist')).getAllByRole('listitem').map((li) => li.querySelector('.t')?.textContent);

describe('setlist editor', () => {
  const start = () => ({ ...addSongs(newSetlist('Sunday'), ['a', 'b', 'c']), id: 'x' });

  it('lists setlists with their song count and opens one', () => {
    render(<Harness initial={[start()]} />);
    expect(screen.getByText('3 songs')).toBeTruthy();
    fireEvent.click(screen.getByText('Sunday'));
    expect(order()).toEqual(['1. Alpha', '2. Beta', '3. Gamma']);
  });

  it('moves songs up and down and removes one', () => {
    render(<Harness initial={[start()]} />);
    fireEvent.click(screen.getByText('Sunday'));
    fireEvent.click(screen.getByLabelText('Move Gamma up'));
    expect(order()).toEqual(['1. Alpha', '2. Gamma', '3. Beta']);
    fireEvent.click(screen.getByLabelText('Move Alpha down'));
    expect(order()).toEqual(['1. Gamma', '2. Alpha', '3. Beta']);
    fireEvent.click(screen.getByLabelText('Remove Alpha from setlist'));
    expect(order()).toEqual(['1. Gamma', '2. Beta']);
  });

  it('adds several ticked songs at once, keeping repeats', () => {
    render(<Harness initial={[start()]} />);
    fireEvent.click(screen.getByText('Sunday'));
    fireEvent.click(screen.getByText('Add songs'));
    fireEvent.click(screen.getByLabelText(/Beta/));
    fireEvent.click(screen.getByLabelText(/Alpha/));
    fireEvent.click(screen.getByText('Add 2 songs'));
    expect(order()).toEqual(['1. Alpha', '2. Beta', '3. Gamma', '4. Beta', '5. Alpha']);
  });

  it('plays from the start or from a tapped song', () => {
    const play = vi.fn();
    render(<Harness initial={[start()]} onPlay={play} />);
    fireEvent.click(screen.getByText('Sunday'));
    fireEvent.click(screen.getByText('▶ Play from the start'));
    expect(play).toHaveBeenLastCalledWith('x', 0);
    fireEvent.click(screen.getByText('2. Beta'));
    expect(play).toHaveBeenLastCalledWith('x', 1);
  });

  it('creates a setlist and duplicates it', () => {
    render(<Harness initial={[start()]} />);
    fireEvent.click(screen.getByText('Sunday'));
    fireEvent.click(screen.getByText('Duplicate'));
    expect((screen.getByLabelText('Setlist name') as HTMLInputElement).value).toBe('Sunday (copy)');
    expect(order()).toEqual(['1. Alpha', '2. Beta', '3. Gamma']);
  });
});

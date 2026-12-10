// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CollectQueue } from './CollectQueue';
import { queuedFrom } from '../lib/collect';

afterEach(cleanup);

const mk = (word: string, n: number) =>
  queuedFrom({ url: `https://chords.example/${n}`, title: `${word} by The Band`, candidates: [`G       D\n${word} my friend\nC       G\nSing along`] });

function setup() {
  const items = [mk('Hello', 1), mk('Goodbye', 2)];
  const props = {
    items,
    onEdit: vi.fn(), onRemove: vi.fn(), onClear: vi.fn(),
    onSaveMany: vi.fn().mockResolvedValue(undefined),
    onDone: vi.fn(),
  };
  render(<CollectQueue {...props} />);
  return props;
}

describe('queue screen', () => {
  it('lists songs with site and chord count, and previews one', () => {
    setup();
    expect(screen.getByText('Your queue (2 songs)')).toBeTruthy();
    expect(screen.getAllByText(/chords\.example · 3 chords/)).toHaveLength(2);
    fireEvent.click(screen.getAllByText('Preview')[0]);
    expect(screen.getByText(/Hello my friend/)).toBeTruthy();
  });

  it('save all sends every song to onSaveMany, then reports them done', async () => {
    const p = setup();
    fireEvent.click(screen.getByText('Save all (2)'));
    await waitFor(() => expect(p.onDone).toHaveBeenCalled());
    const sent = p.onSaveMany.mock.calls[0][0];
    expect(sent.map((r: { title: string }) => r.title)).toEqual(['Hello', 'Goodbye']);
    expect(p.onDone).toHaveBeenCalledWith(p.items.map((i) => i.id));
  });

  it('removes one song and clears only after a confirm', () => {
    const p = setup();
    fireEvent.click(screen.getByLabelText('Remove Hello'));
    expect(p.onRemove).toHaveBeenCalledWith(p.items[0].id);
    fireEvent.click(screen.getByText('Clear queue'));
    expect(p.onClear).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Yes, clear the queue'));
    expect(p.onClear).toHaveBeenCalled();
  });
});

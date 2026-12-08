// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PhotoImport } from './PhotoImport';

afterEach(cleanup);

const songs = [
  { title: 'Luz Del Alba', text: 'Sol      Do\nDespierta mi alma al cantar' },
  { title: 'Rio De Paz', text: 'Lam    Mi7\nCorre el rio hacia el mar' },
];

async function pick(read: ReturnType<typeof vi.fn>, onSaveMany = vi.fn()) {
  render(<PhotoImport read={read as never} onSaveMany={onSaveMany} />);
  const input = screen.getByLabelText('Choose photos') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
  await screen.findByText(/Found \d songs?/);
  return onSaveMany;
}

describe('PhotoImport', () => {
  it('shows one card per song and saves the ticked ones', async () => {
    const save = await pick(vi.fn().mockResolvedValue(songs));
    expect(screen.getAllByLabelText(/^Title of song/)).toHaveLength(2);
    fireEvent.click(screen.getByText('Save 2 songs'));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0].map((r: { title: string }) => r.title)).toEqual(['Luz Del Alba', 'Rio De Paz']);
  });

  it('leaves out a song that is unticked', async () => {
    const save = await pick(vi.fn().mockResolvedValue(songs));
    fireEvent.click(screen.getAllByLabelText('Save this song')[1]);
    fireEvent.click(screen.getByText('Save 1 song'));
    expect(save.mock.calls[0][0]).toHaveLength(1);
  });

  it('joins a card with the song above', async () => {
    await pick(vi.fn().mockResolvedValue(songs));
    expect(screen.queryAllByText('Join with the song above')).toHaveLength(1);
    fireEvent.click(screen.getByText('Join with the song above'));
    expect(screen.getByText('Save 1 song')).toBeTruthy();
    expect((screen.getByLabelText('Chart of song 1') as HTMLTextAreaElement).value).toContain('Corre el rio');
  });

  it('shows a plain message when a photo cannot be read', async () => {
    render(<PhotoImport read={vi.fn().mockRejectedValue(new Error('x')) as never} onSaveMany={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Choose photos'), { target: { files: [new File(['x'], 'a.jpg')] } });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain("Couldn't read this photo"));
  });

  it('lists chords that were guessed, until the player fixes them in the text', async () => {
    const guessed = [{ title: 'Luz Del Alba', text: 'La     Fa#m\nDespierta mi alma', checks: [{ chord: 'Fa#m', read: 'Fam' }] }];
    await pick(vi.fn().mockResolvedValue(guessed));
    expect(screen.getByRole('note').textContent).toBe('Check these chords: Fa#m (read as Fam)');
    fireEvent.change(screen.getByLabelText('Chart of song 1'), { target: { value: 'La     Fam\nDespierta mi alma' } });
    expect(screen.queryByRole('note')).toBeNull();
  });
});

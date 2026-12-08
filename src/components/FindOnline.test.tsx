// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FindOnline } from './FindOnline';
import type { Candidate } from '../lib/lookup';

afterEach(cleanup);
const cand: Candidate = { source: 'musicbrainz', title: 'Cuán Grande', artist: 'Ana', album: 'Himnos', year: 1999, score: 0.9, confidence: 'high', url: 'https://musicbrainz.org/recording/1' };

describe('FindOnline', () => {
  it('searches only on tap, lists candidates and reports the choice', async () => {
    const search = vi.fn(() => Promise.resolve([cand]));
    const onUse = vi.fn();
    render(<FindOnline title="Cuán Grande" artist="" onUse={onUse} search={search} />);
    expect(search).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Find details online' }));
    await waitFor(() => screen.getByText('Cuán Grande'));
    expect(screen.getByText(/^MusicBrainz ·/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Replace what's there/));
    fireEvent.click(screen.getByRole('button', { name: 'Use this' }));
    expect(onUse).toHaveBeenCalledWith(cand, true);
    fireEvent.click(screen.getByRole('button', { name: 'None of these' }));
    expect(screen.queryByText('Cuán Grande')).toBeNull();
  });
  it('is disabled offline', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<FindOnline title="X" artist="" onUse={() => {}} search={vi.fn()} />);
    expect((screen.getByRole('button', { name: 'Find details online' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Needs internet')).toBeTruthy();
  });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Catalog } from './Catalog';
import { CatalogLoad, parseCatalogFile } from '../lib/songCatalog';
import { FIXTURE_EN, FIXTURE_ES } from '../lib/songCatalog.fixture';
import type { Song } from '../lib/song';

afterEach(cleanup);

const data: CatalogLoad = { songs: [...parseCatalogFile(FIXTURE_EN, 'en'), ...parseCatalogFile(FIXTURE_ES, 'es')], missing: [] };
const load = () => Promise.resolve(data);
const setup = (over: Partial<Parameters<typeof Catalog>[0]> = {}) => {
  const props = { mine: [] as Song[], naming: 'letters' as const, onAdd: vi.fn(), onOpen: vi.fn(), onToggleFavorite: vi.fn(), load, ...over };
  render(<Catalog {...props} />);
  return props;
};

describe('Catalog view', () => {
  it('shows a friendly note when the catalog is missing', async () => {
    setup({ load: () => Promise.resolve({ songs: [], missing: ['en', 'es'] }) });
    expect(await screen.findByText('Catalog not available yet.')).toBeTruthy();
  });

  it('lists songs, filters by language chip and kind chip', async () => {
    setup();
    await screen.findByText('Green Hills');
    expect(screen.getByText('Canción de Paz')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Español' }));
    expect(screen.queryByText('Green Hills')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    fireEvent.click(screen.getByRole('button', { name: 'Choruses' }));
    expect(screen.getByText('Small Light')).toBeTruthy();
    expect(screen.queryByText('Green Hills')).toBeNull();
  });

  it('starts on Español when chords are shown as Do Re Mi', async () => {
    setup({ naming: 'solfege' });
    await screen.findByText('Canción de Paz');
    expect(screen.queryByText('Green Hills')).toBeNull();
  });

  it('shows the chord hint and opens a preview with Add to my songs', async () => {
    const p = setup();
    await screen.findByText('Green Hills');
    expect(screen.getAllByText('Chords: The Chord Caddie').length).toBe(2);
    fireEvent.click(screen.getByText('Green Hills'));
    expect(screen.getByText('Words 1779; public domain')).toBeTruthy();
    expect(screen.getByTestId('catalog-chart').textContent).toContain('Green hills are calling me');
    fireEvent.click(screen.getByRole('button', { name: 'Add to my songs' }));
    expect(p.onAdd).toHaveBeenCalledWith(expect.objectContaining({ id: 'en-green-hills', authors: expect.objectContaining({ words: 'A. Writer' }) }), false);
  });

  it('the star on a song that is not mine adds it as a favorite', async () => {
    const p = setup();
    await screen.findByText('Small Light');
    fireEvent.click(screen.getAllByRole('button', { name: 'Add to favorites' })[2]);
    expect(p.onAdd).toHaveBeenCalledWith(expect.objectContaining({ id: 'en-small-light' }), true);
    expect(p.onToggleFavorite).not.toHaveBeenCalled();
  });

  it('marks songs already added, offers Open, and toggles the star of a saved one', async () => {
    const mine = [{ id: 'm1', title: 'Green Hills', catalogId: 'en-green-hills', favorite: true, lines: [] }] as unknown as Song[];
    const p = setup({ mine });
    await screen.findByText('Green Hills');
    expect(screen.getByText(/In my songs/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove from favorites' }));
    expect(p.onToggleFavorite).toHaveBeenCalledWith('m1');
    fireEvent.click(screen.getByText('Green Hills'));
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(p.onOpen).toHaveBeenCalledWith('m1');
    await waitFor(() => expect(p.onAdd).not.toHaveBeenCalled());
  });
});

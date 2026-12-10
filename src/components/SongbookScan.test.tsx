// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PhotoImport } from './PhotoImport';
import { sortPhotos } from './SongbookScan';
import type { OcrLine } from '../lib/ocr/layout';
import type { PageReader } from '../lib/ocr/reader';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function row(y: number, text: string, h = 20, cw = 10): OcrLine {
  return { words: [...text.matchAll(/\S+/g)].map((m) => ({
    text: m[0], confidence: 92,
    bbox: { x0: 100 + m.index! * cw, x1: 100 + (m.index! + m[0].length) * cw, y0: y, y1: y + h },
  })) };
}
const song = (n: number, name: string, y: number): OcrLine[] => [
  row(y, `${n}. ${name}`, 30, 14),
  row(y + 50, 'Sol      Do'),
  row(y + 80, `Primera linea de ${name}`),
  row(y + 110, 'Re7       Sol'),
  row(y + 140, `Segunda linea de ${name}`),
];

/** Each file name says what the page holds. */
const content: Record<string, OcrLine[]> = {
  'p1.jpg': [...song(1, 'Alba', 100), ...song(2, 'Rio', 400)],
  'p2.jpg': [row(100, 'Do    Sol'), row(130, 'Sigue el rio hasta el final'), ...song(3, 'Mar', 300)],
  'p3.jpg': [...song(6, 'Luz', 100)],
  'bad.jpg': [],
};

function stubReader() {
  const gates: Record<string, () => void> = {};
  const reader: PageReader = {
    read: vi.fn(async (file: Blob, onProgress?: (p: number, s: boolean) => void) => {
      const name = (file as File).name;
      onProgress?.(50, false);
      if (name === 'bad.jpg') throw new Error('unreadable');
      if (name.startsWith('slow')) await new Promise<void>((res) => { gates[name] = res; });
      return content[name.replace('slow-', '')] ?? content['p1.jpg'];
    }),
    close: vi.fn(async () => {}),
  };
  const makeReader = vi.fn(async () => reader);
  return { reader, makeReader, gates };
}

const file = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

function setup(extra: Partial<React.ComponentProps<typeof PhotoImport>> = {}) {
  const stub = stubReader();
  const onSaveMany = vi.fn();
  render(<PhotoImport onSaveMany={onSaveMany} lastBook="Himnario" makeReader={stub.makeReader} {...extra} />);
  fireEvent.click(screen.getByText('Scan a whole songbook'));
  return { ...stub, onSaveMany };
}
const take = (name: string) =>
  fireEvent.change(screen.getByLabelText('Take a page photo'), { target: { files: [file(name)] } });

describe('Scan a whole songbook', () => {
  it('starts with the last songbook name and a Take page 1 button', () => {
    setup();
    expect((screen.getByLabelText('Songbook name') as HTMLInputElement).value).toBe('Himnario');
    expect(screen.getByText('Take page 1')).toBeTruthy();
    expect(screen.getByText(/Pages: 0 · Songs found: 0/)).toBeTruthy();
  });

  it('reads pages one at a time in the background and counts them', async () => {
    const { reader, makeReader, gates } = setup();
    take('slow-p1.jpg');
    take('p2.jpg');
    expect(screen.getByText('Next page')).toBeTruthy();
    await waitFor(() => expect(screen.getByText(/Reading… 50%/)).toBeTruthy());
    expect(screen.getByText('Waiting…')).toBeTruthy();
    expect(reader.read).toHaveBeenCalledTimes(1);
    expect((screen.getByText(/Reading 2 pages/) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { gates['slow-p1.jpg'](); });
    await waitFor(() => expect(screen.getByText(/Pages: 2 · Songs found: 3/)).toBeTruthy());
    expect(makeReader).toHaveBeenCalledTimes(1);
    expect(reader.read).toHaveBeenCalledTimes(2);
    expect(screen.getByText('2 songs')).toBeTruthy();
    expect(screen.getByText('1 song')).toBeTruthy();
  });

  it('opens review cards with page numbers and joins the song carried to the next page', async () => {
    const { onSaveMany } = setup();
    take('p1.jpg');
    take('p2.jpg');
    const done = await screen.findByText('Done — review 3 songs');
    fireEvent.click(done);
    expect(screen.getByText(/Found 3 songs/)).toBeTruthy();
    expect(screen.getByText('Song 1 · Page 1')).toBeTruthy();
    expect(screen.getByText('Song 2 · Pages 1–2')).toBeTruthy();
    expect(screen.getByText('Song 3 · Page 2')).toBeTruthy();
    expect((screen.getByLabelText('Chart of song 2') as HTMLTextAreaElement).value).toContain('Sigue el rio hasta el final');
    fireEvent.click(screen.getByText('Save 3 songs'));
    const saved = onSaveMany.mock.calls[0][0];
    expect(saved.map((r: { title: string; number: number; book: string }) => [r.title, r.number, r.book])).toEqual([
      ['Alba', 1, 'Himnario'], ['Rio', 2, 'Himnario'], ['Mar', 3, 'Himnario'],
    ]);
  });

  it('hints at a missing song when the numbering jumps', async () => {
    setup();
    take('p2.jpg'); // ends at 3
    take('p3.jpg'); // starts at 6
    fireEvent.click(await screen.findByText(/Done — review/));
    expect(screen.getAllByRole('note').some((n) => n.textContent === 'Songs 4 and 5 seem to be missing — check pages 1 and 2')).toBe(true);
  });

  it('marks a page it could not read and lets the player retake it', async () => {
    setup();
    take('bad.jpg');
    expect(await screen.findByText("Couldn't read — retake")).toBeTruthy();
    fireEvent.click(screen.getByText('Retake'));
    fireEvent.change(screen.getByLabelText('Take a page photo'), { target: { files: [file('p1.jpg')] } });
    await waitFor(() => expect(screen.getByText(/Pages: 1 · Songs found: 2/)).toBeTruthy());
    expect(screen.queryByText("Couldn't read — retake")).toBeNull();
  });

  it('removes a page and moves pages with the arrows', async () => {
    setup();
    take('p1.jpg');
    take('p3.jpg');
    await screen.findByText(/Songs found: 3/);
    fireEvent.click(screen.getByLabelText('Move page 2 earlier'));
    fireEvent.click(screen.getByText(/Done — review/));
    const cards = screen.getAllByLabelText(/^Title of song/) as HTMLInputElement[];
    expect(cards.map((c) => c.value)).toEqual(['Luz', 'Alba', 'Rio']);
    fireEvent.click(screen.getByText('Back to the pages'));
    const strip = screen.getByLabelText('Pages');
    fireEvent.click(within(strip).getAllByText('Remove')[0]);
    await waitFor(() => expect(screen.getByText(/Pages: 1 · Songs found: 2/)).toBeTruthy());
  });

  it('adds gallery photos in file-name order', async () => {
    const { reader } = setup();
    fireEvent.change(screen.getByLabelText('Choose page photos'), { target: { files: [file('p3.jpg'), file('p1.jpg'), file('p2.jpg')] } });
    await screen.findByText(/Songs found: 4/);
    expect((reader.read as ReturnType<typeof vi.fn>).mock.calls.map((c) => (c[0] as File).name)).toEqual(['p1.jpg', 'p2.jpg', 'p3.jpg']);
  });

  it('asks before leaving with pages that are not saved', () => {
    setup();
    fireEvent.click(screen.getByText('Close')); // nothing taken yet: leaves quietly
    expect(screen.queryByText('Scan a whole songbook', { selector: 'h3' })).toBeNull();
    fireEvent.click(screen.getByText('Scan a whole songbook'));
    take('p1.jpg');
    const ask = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    fireEvent.click(screen.getByText('Close'));
    expect(ask).toHaveBeenCalledWith('You have 1 page not saved. Leave anyway?');
    expect(screen.getByText('Scan a whole songbook', { selector: 'h3' })).toBeTruthy();
    fireEvent.click(screen.getByText('Close'));
    expect(screen.queryByText('Scan a whole songbook', { selector: 'h3' })).toBeNull();
  });

  it('warns the browser before the page is closed while pages are unsaved', () => {
    setup();
    const quiet = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(quiet);
    expect(quiet.defaultPrevented).toBe(false);
    take('p1.jpg');
    const loud = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(loud);
    expect(loud.defaultPrevented).toBe(true);
  });
});

describe('sortPhotos', () => {
  it('sorts by file name with numbers counted as numbers, then by time', () => {
    const out = sortPhotos([
      { name: 'IMG_10.jpg', lastModified: 1 }, { name: 'IMG_9.jpg', lastModified: 2 },
      { name: 'IMG_2.jpg', lastModified: 9 }, { name: 'IMG_2.jpg', lastModified: 3 },
    ]);
    expect(out.map((f) => `${f.name}@${f.lastModified}`)).toEqual(['IMG_2.jpg@3', 'IMG_2.jpg@9', 'IMG_9.jpg@2', 'IMG_10.jpg@1']);
  });
});

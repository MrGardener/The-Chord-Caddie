// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { Tuner } from './Tuner';

vi.mock('./useWakeLock', () => ({ useWakeLock: () => undefined }));

afterEach(cleanup);

describe('Tuner views', () => {
  it('lists the instruments in order', () => {
    render(<Tuner tuningId="standard" onTuning={() => undefined} />);
    const opts = Array.from((screen.getByLabelText('Instrument') as HTMLSelectElement).options).map((o) => o.text);
    expect(opts).toEqual(['Guitar', 'Ukulele', 'Charango', 'Piano', 'Quena', 'Any instrument']);
    expect(screen.getAllByRole('button').filter((b) => b.className.includes('string-btn')).length).toBe(6);
  });
  it('piano shows 88 keys and no string grid', () => {
    const { container } = render(<Tuner tuningId="piano" onTuning={() => undefined} />);
    expect(container.querySelectorAll('.pkey').length).toBe(88);
    expect(container.querySelector('.string-btn')).toBeNull();
  });
  it('quena shows 15 notes with fingerings and names in Do Re Mi', () => {
    const onKey = vi.fn();
    const { container } = render(<Tuner tuningId="quena" onTuning={() => undefined} naming="solfege" quenaKey="G" onQuenaKey={onKey} />);
    expect(container.querySelectorAll('.quena-note').length).toBe(15);
    expect(container.querySelector('.quena-note')!.textContent).toContain('Sol');
    fireEvent.click(container.querySelectorAll('.quena-note')[1]);
    expect(screen.getByTestId('quena-fingering').textContent).toContain('front holes 1 to 5 covered');
    fireEvent.click(screen.getByText("Find my quena's key"));
    expect(screen.getByText(/Cover all six front holes/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Quena key'), { target: { value: 'A' } });
    expect(onKey).toHaveBeenCalledWith('A');
  });
  it('note finder has a history area', () => {
    render(<Tuner tuningId="any" onTuning={() => undefined} />);
    expect(screen.getByLabelText('Last notes')).toBeTruthy();
  });
});

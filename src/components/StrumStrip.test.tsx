// @vitest-environment jsdom
import { describe, expect, it, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { StrumStrip, StrumTools } from './StrumStrip';
import { getPattern } from '../lib/strum';

afterEach(cleanup);

describe('StrumStrip', () => {
  it('shows arrows with counts under them', () => {
    const folk = getPattern('folk')!;
    render(<StrumStrip pattern={folk} bpm={80} running={false} click={false} practice={false} onPractice={() => undefined} />);
    const slots = screen.getAllByRole('listitem');
    expect(slots).toHaveLength(8);
    expect(slots.map((s) => s.querySelector('.arrow')?.textContent).join('')).toBe('↓·↓↑·↑↓↑');
    expect(slots.map((s) => s.querySelector('.count')?.textContent).join('')).toBe('1&2&3&4&');
    expect(screen.getByText('Folk / pop')).toBeTruthy();
  });

  it('shows mutes and 6/8 counts', () => {
    render(<StrumStrip pattern={getPattern('six-eight')!} bpm={60} running={false} click={false} practice={false} onPractice={() => undefined} />);
    expect(screen.getAllByRole('listitem').map((s) => s.querySelector('.count')?.textContent).join('')).toBe('123456');
    cleanup();
    render(<StrumStrip pattern={getPattern('chuck')!} bpm={60} running={false} click={false} practice={false} onPractice={() => undefined} />);
    expect(screen.getAllByRole('listitem')[2].querySelector('.arrow')?.textContent).toBe('✕');
  });
});

describe('StrumTools editor', () => {
  it('cycles slots and saves a custom pattern', () => {
    let saved = '';
    render(<StrumTools patternRef="downs" bpm={80} click={false} onPattern={(r) => { saved = r; }} onBpm={() => undefined} onClick={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Strumming pattern'), { target: { value: '__make__' } });
    const first = screen.getAllByRole('button', { name: /^Slot 1:/ })[0];
    fireEvent.click(first); // down -> up
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saved).toBe('custom:4/4:U-D-D-D-');
  });
});

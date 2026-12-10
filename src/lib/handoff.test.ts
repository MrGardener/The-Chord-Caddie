// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buttonCode, bookmarkletHref, readHandoff, importHandoff, fromClipboardText, toClipboardText } from './handoff';

const APP = 'https://me.github.io/caddie/';

/** Run the button on the current jsdom page and return the address it opened. */
function press(): string {
  let opened = '';
  vi.spyOn(window, 'open').mockImplementation((u) => { opened = String(u); return window; });
  new Function(buttonCode(APP))();
  return opened;
}

const sent = (to: string) => {
  const u = new URL(to);
  return readHandoff({ hash: u.hash, search: '' })!;
};

beforeEach(() => {
  document.body.innerHTML = '';
  document.title = '';
  getSelection()?.removeAllRanges();
});

describe('send button', () => {
  it('reads chart data embedded in the page', () => {
    document.title = 'HELLO CHORDS by The Band @ Some Site';
    const data = { store: { page: { content: '[Verse]\n[tab][ch]G[/ch]    [ch]D[/ch]\nHello my friend[/tab]' } } };
    document.body.innerHTML = `<div data-content='${JSON.stringify(data)}'></div><nav>Menu</nav>`;
    const to = press();
    expect(to.startsWith(APP + '#send=')).toBe(true);
    const r = importHandoff(sent(to));
    expect([r.title, r.artist]).toEqual(['HELLO', 'The Band']);
    expect(r.lines[1]).toMatchObject({ text: 'Hello my friend' });
    expect(r.lines[1].chords.map((c) => c.chord)).toEqual(['G', 'D']);
  });

  it('reads <pre> blocks and keeps the simplest version', () => {
    document.body.innerHTML = '<pre>Gmaj7   Dsus4/F#\nHello friend</pre><pre>G       D\nHello friend</pre>';
    // jsdom has no layout, so give <pre> an innerText like a browser does.
    Object.defineProperty(HTMLElement.prototype, 'innerText', { configurable: true, get() { return this.textContent; } });
    const r = importHandoff(sent(press()));
    expect(r.versionsFound).toBe(2);
    expect(r.lines[0].chords.map((c) => c.chord)).toEqual(['G', 'D']);
  });

  it('prefers the selected text', () => {
    document.body.innerHTML = '<pre>A  E\nwrong one</pre><p id="s">C        G\nThe one I selected</p>';
    const range = document.createRange();
    range.selectNodeContents(document.getElementById('s')!);
    getSelection()!.addRange(range);
    const h = sent(press());
    expect(h.candidates).toHaveLength(1);
    expect(h.candidates[0]).toContain('The one I selected');
  });

  it('is a single-line javascript: link', () => {
    const href = bookmarkletHref(APP);
    expect(href.startsWith('javascript:')).toBe(true);
    expect(href).not.toMatch(/[\s#]/);
  });
});

describe('collect variant', () => {
  it('asks for the queue in the address and still reads the song', () => {
    document.body.innerHTML = '<pre>G       D\nHello friend</pre>';
    Object.defineProperty(HTMLElement.prototype, 'innerText', { configurable: true, get() { return this.textContent; } });
    let opened = '';
    vi.spyOn(window, 'open').mockImplementation((u) => { opened = String(u); return window; });
    new Function(buttonCode(APP, true))();
    expect(opened.startsWith(APP + '#collect=')).toBe(true);
    const u = new URL(opened);
    const h = readHandoff({ hash: u.hash, search: '' })!;
    expect(h.collect).toBe(true);
    expect(importHandoff(h).lines[0].chords.map((c) => c.chord)).toEqual(['G', 'D']);
    expect(readHandoff({ hash: new URL(press()).hash, search: '' })!.collect).toBeUndefined();
    expect(bookmarkletHref(APP, true)).not.toMatch(/[\s#]/);
  });
});

describe('other ways in', () => {
  it('reads the Android share sheet', () => {
    const h = readHandoff({ hash: '', search: '?title=Song&text=' + encodeURIComponent('G  D\nla la') })!;
    expect(importHandoff(h).lines[0].chords.map((c) => c.chord)).toEqual(['G', 'D']);
    expect(readHandoff({ hash: '', search: '?text=' + encodeURIComponent('https://x.y/song') })).toEqual({
      url: 'https://x.y/song', title: undefined, candidates: [],
    });
    expect(readHandoff({ hash: '', search: '' })).toBeNull();
  });

  it('round-trips through the clipboard, and accepts plain chart text', () => {
    const h = { url: 'https://x.y', title: 'T', candidates: ['G  D\nla'] };
    expect(fromClipboardText(toClipboardText(h))).toEqual(h);
    expect(fromClipboardText('C  G\nhi')).toEqual({ candidates: ['C  G\nhi'] });
  });

  it('ignores a damaged address', () => {
    expect(readHandoff({ hash: '#send=%E0%A4%A', search: '' })).toBeNull();
  });
});

// URL / HTML / text import: find every version on a page and keep the simplest as the baseline.
import { parseChart, ParsedChart, allChordNames } from './chart';
import { parseChord } from '../theory/chord';

export interface ImportResult extends ParsedChart {
  versionsFound: number;
  sourceUrl?: string;
}

const looksLikeHtml = (s: string) => /<(html|body|div|pre|p|span|br)\b/i.test(s);

function decodeEntities(s: string): string {
  // DOMParser builds an inert document: nothing in it runs.
  return new DOMParser().parseFromString(`<pre>${s.replace(/</g, '&lt;')}</pre>`, 'text/html').body.textContent || '';
}

/** Bracket-tag markup some chord sites embed in page data: [ch]G[/ch], [tab]...[/tab]. */
export function markupToText(s: string): string {
  return s
    .replace(/\[ch\](.*?)\[\/ch\]/g, '$1')
    .replace(/\[\/?tab\]/g, '')
    .replace(/\\r\\n|\\n/g, '\n');
}

function collectMarkupStrings(value: unknown, out: string[]): void {
  if (typeof value === 'string') {
    if (value.includes('[ch]')) out.push(markupToText(value));
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) collectMarkupStrings(v, out);
  }
}

/** Every chart-like text block on a page. */
export function htmlCandidates(html: string): string[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out: string[] = [];

  doc.querySelectorAll('[data-content]').forEach((el) => {
    try { collectMarkupStrings(JSON.parse(el.getAttribute('data-content') || ''), out); } catch { /* not JSON */ }
  });
  doc.querySelectorAll('script').forEach((el) => {
    const t = el.textContent || '';
    if (!t.includes('[ch]')) return;
    for (const m of t.matchAll(/"content"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
      try { out.push(markupToText(JSON.parse(`"${m[1]}"`))); } catch { /* skip */ }
    }
  });
  doc.querySelectorAll('pre').forEach((el) => {
    el.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    out.push(el.textContent || '');
  });
  if (out.length === 0) {
    doc.querySelectorAll('script,style,nav,header,footer').forEach((el) => el.remove());
    doc.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    doc.querySelectorAll('p,div,li').forEach((el) => el.append('\n'));
    out.push(doc.body?.textContent || '');
  }
  return out.map((s) => (s.includes('&') ? decodeEntities(s) : s));
}

export function htmlTitle(html: string): { title?: string; artist?: string } {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const raw =
    doc.querySelector('meta[property="og:title"]')?.getAttribute('content') || doc.querySelector('title')?.textContent || '';
  return splitTitle(raw);
}

/** "Song Chords by Artist | Site" or "Artist - Song Chords" → title and artist. */
export function splitTitle(raw: string): { title?: string; artist?: string } {
  const t = raw.split(/\s+[|@]\s+/)[0].trim();
  const by = /^(.*?)\s+(?:chords|tabs|lyrics)?\s*(?:by)\s+(.*)$/i.exec(t);
  if (by) return { title: by[1].replace(/\s+(chords|tabs|lyrics)$/i, '').trim(), artist: by[2].trim() };
  const dash = /^(.*?)\s+[-–]\s+(.*)$/.exec(t);
  if (dash) return { artist: dash[1].trim(), title: dash[2].replace(/\s+(chords|tabs|lyrics)$/i, '').trim() };
  return { title: t || undefined };
}

/** Simplest version wins: fewest distinct chords, then fewest rich chords (7ths, slash, extensions), then most lyric lines. */
export function pickBaseline(candidates: string[]): { chart: ParsedChart; versions: number } | null {
  const parsed = candidates
    .map((text) => parseChart(text))
    .filter((c) => allChordNames(c.lines).length >= 2);
  if (!parsed.length) return null;
  const rich = (n: string) => {
    const c = parseChord(n)!;
    return c.seventh !== 'none' || c.extended || c.bass !== undefined || c.triad !== 'maj' && c.triad !== 'min';
  };
  const score = (c: ParsedChart) => ({
    unique: new Set(allChordNames(c.lines)).size,
    rich: new Set(allChordNames(c.lines).filter(rich)).size,
    lyrics: c.lines.filter((l) => l.kind === 'lyric' && l.text.trim()).length,
  });
  parsed.sort((a, b) => {
    const sa = score(a), sb = score(b);
    return sa.unique - sb.unique || sa.rich - sb.rich || sb.lyrics - sa.lyrics;
  });
  return { chart: parsed[0], versions: parsed.length };
}

export function importText(input: string, sourceUrl?: string): ImportResult {
  const html = looksLikeHtml(input);
  const candidates = html ? htmlCandidates(input) : [input];
  return importCandidates(candidates, html ? htmlTitle(input) : {}, sourceUrl);
}

/** Pick the baseline from chart texts already pulled out of a page. */
export function importCandidates(candidates: string[], meta: { title?: string; artist?: string }, sourceUrl?: string): ImportResult {
  const best = pickBaseline(candidates);
  if (!best) throw new Error('No chords found. Paste the chart text (chords above lyrics) or the page HTML.');
  return {
    ...best.chart,
    title: best.chart.title || meta.title,
    artist: best.chart.artist || meta.artist,
    versionsFound: best.versions,
    sourceUrl,
  };
}

/** Direct fetch, then the optional proxy. `{url}` in the proxy is replaced, otherwise the URL is appended. */
export async function fetchPage(url: string, proxy?: string, fetcher: typeof fetch = fetch): Promise<string> {
  const attempts = [url];
  if (proxy) attempts.push(proxy.includes('{url}') ? proxy.replace('{url}', encodeURIComponent(url)) : proxy + encodeURIComponent(url));
  let lastError = '';
  for (const target of attempts) {
    try {
      const res = await fetcher(target);
      if (res.ok) return await res.text();
      lastError = `HTTP ${res.status}`;
    } catch (e) {
      lastError = (e as Error).message;
    }
  }
  throw new Error(
    `This site blocked the download (${lastError}). Open the page, copy the chart (or the page source), and paste it below.`,
  );
}

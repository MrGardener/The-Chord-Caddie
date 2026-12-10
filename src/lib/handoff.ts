// Songs handed to the app from outside: the "Send to Chord Caddie" button, the Android share
// sheet, or the clipboard (for the iPhone Home Screen app, which has its own storage).
import { importCandidates, splitTitle, ImportResult } from './parse/importer';

/** `collect` is set when the sender asked for the queue explicitly (the Collect bookmark). */
export interface Handoff { url?: string; title?: string; candidates: string[]; collect?: boolean }

/**
 * Runs on the song page the player is viewing, so it reads exactly what they see, after any
 * checks the site shows to visitors. Selected text wins; otherwise chart data, then <pre> blocks.
 */
const BUTTON_SOURCE = `(function(){
var c=[],add=function(s){if(s&&s.trim())c.push(s)};
var sel=String(getSelection()||'');
if(sel.trim().length>20)add(sel);else{
var mk=function(s){return s.replace(/\\[ch\\]([\\s\\S]*?)\\[\\/ch\\]/g,'$1').replace(/\\[\\/?tab\\]/g,'')};
var walk=function(v){if(typeof v=='string'){if(v.indexOf('[ch]')>-1)add(mk(v))}else if(v&&typeof v=='object')for(var k in v)walk(v[k])};
document.querySelectorAll('[data-content]').forEach(function(e){try{walk(JSON.parse(e.getAttribute('data-content')))}catch(x){}});
if(!c.length)document.querySelectorAll('pre').forEach(function(e){add(e.innerText)});
if(!c.length)add(document.body.innerText)}
var to=APP+'#HASH='+encodeURIComponent(JSON.stringify({v:1,u:location.href,t:document.title,c:c}));
if(!window.open(to,'_blank'))location.href=to})()`;

/** `collect` builds the variant that always adds the song to the queue. */
export function buttonCode(appUrl: string, collect = false): string {
  return BUTTON_SOURCE.replace('HASH', collect ? 'collect' : 'send').replace('APP', JSON.stringify(appUrl)).replace(/\n/g, '');
}

export function bookmarkletHref(appUrl: string, collect = false): string {
  return 'javascript:' + encodeURIComponent(buttonCode(appUrl, collect));
}

interface Wire { v: 1; u?: string; t?: string; c: string[] }

function fromWire(text: string): Handoff | null {
  try {
    const w = JSON.parse(text) as Wire;
    if (w && w.v === 1 && Array.isArray(w.c)) return { url: w.u, title: w.t, candidates: w.c.filter((s) => typeof s === 'string') };
  } catch { /* not a handoff */ }
  return null;
}

export const toClipboardText = (h: Handoff) => JSON.stringify({ v: 1, u: h.url, t: h.title, c: h.candidates } satisfies Wire);

/** Clipboard contents: a copied handoff, or plain chart text. */
export function fromClipboardText(text: string): Handoff {
  return fromWire(text) ?? { candidates: [text] };
}

/** A handoff in the page address: `#send=` from the button, or share-sheet query parameters. */
export function readHandoff(loc: { hash: string; search: string }): Handoff | null {
  for (const [prefix, collect] of [['#send=', false], ['#collect=', true]] as const) {
    if (!loc.hash.startsWith(prefix)) continue;
    try {
      const h = fromWire(decodeURIComponent(loc.hash.slice(prefix.length)));
      return h && collect ? { ...h, collect: true } : h;
    } catch { return null; }
  }
  const q = new URLSearchParams(loc.search);
  const text = q.get('text') ?? '';
  const link = q.get('url') ?? (/^https?:\/\/\S+$/.test(text.trim()) ? text.trim() : '');
  if (!text && !link) return null;
  return { url: link || undefined, title: q.get('title') ?? undefined, candidates: text && text.trim() !== link ? [text] : [] };
}

export function importHandoff(h: Handoff): ImportResult {
  return importCandidates(h.candidates, splitTitle(h.title ?? ''), h.url);
}

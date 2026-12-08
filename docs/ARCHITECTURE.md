# The Chord Caddie — Architecture & 5-Step Log

Requirement owner for every item below: **the user**.

## Step 1 — Make the requirements less dumb

| Requirement | Challenge | Outcome |
|---|---|---|
| URL scraper | Browsers cannot read most song sites directly (CORS). A "scraper" that silently fails is useless to a beginner. | Try a direct fetch, then an optional user-configured proxy, and always offer **paste text or HTML** as a first-class path. The same parser serves all three. |
| Simple / Normal / Most Complete | Storing three hand-made versions per song triples data and edit work. | Store one baseline (the simplest version found) and derive all three views with chord theory. |
| Pick the simplest of several versions | "Most likely accurate" can't be checked offline. | Pick the version with the fewest distinct chords; tie-break on the most lyric lines. |
| Starting chord, two modes | Beginners won't know what "reharmonize" means. | Plain labels: **Move everything** (Mode A) and **Fit to new key** (Mode B), each with a one-line explanation and a list of what changed. |
| Two nudge modes | Two separate data models would make saved songs messy. | Every chord stores both `col` (character) and `beat` (grid slot). A toggle chooses which one you edit and display. Switching modes never loses data. |
| Tuner | A full spectrum display is noise for a beginner. | Note, string, cents needle, and a string lock. Nothing more. |
| Chorus jump | "Detect repeats" can be guessed wrong. | Jump only when a section header has **no body** and names a section written out earlier (or a `Repeat Chorus` line). Choruses written out in full scroll normally. |
| Find more songs | No free song API works offline, needs no key, and is stable. | Built-in catalog of well-known beginner songs ranked against the current song; each opens a web search for the chart, which you then import. |
| Strumming patterns | A beginner needs the strum for a song, not a notation lesson. A long list of patterns overwhelms. | Built-in patterns ordered easiest first, shown as arrows with counts. One optional click, off by default. Custom patterns through a small editor. |
| Photo import | Retyping a printed songbook is slow. A cloud reader needs accounts and a server. | On-device OCR (Spanish, self-hosted), lazy-loaded and cached for offline use. Review cards before anything is saved. |
| Do Re Mi chord names | The owner's printed songbook uses solfège, which the parser didn't understand. | Songs store letter names. A global toggle changes the display, and a Do Re Mi chart switches it automatically. Typing accepts both. |

### Getting songs off websites (revisited, owner: the user)

The goal is to get any requested song off the site it lives on. Challenge: a page can't read another site's content (CORS), and many chord sites also show bot checks to servers. Decision:

- **Send to Chord Caddie button** (a bookmarklet, `src/lib/handoff.ts`). It runs on the page the player already has open, so it reads exactly what they see, after any checks the site shows visitors. It needs no server or account. Selected text wins, then chart data embedded in the page, then `<pre>` blocks. The song arrives in the address (`#send=`), and the existing parser picks the simplest version.
- **Android share sheet** (`share_target` in the manifest): selected text shared to the app is imported the same way.
- **iPhone Home Screen app** keeps its own storage, separate from Safari, so the clipboard bridges it: *Copy this song*, then *Paste from clipboard*.
- **Deferred:** a personal download relay (needs an account; the owner has none yet), which would also enable batch import by URL. Not planned: anything that defeats bot checks.

### Tuner stability (owner: the user)

Raw autocorrelation readings jitter by ±15 cents and sometimes slip an octave, so the needle swung side to side. `src/lib/tuner/stabilizer.ts` adds:
- a 1-D Kalman filter on cents (process noise 1, measurement noise 36: about a 0.1 s response at 60 frames/s),
- a jump gate: a reading more than 60 cents from the estimate, or on another string, counts only after 4 frames in a row,
- in-tune hysteresis (enter at ±4 cents, leave at ±7) and peg advice.

The tuner (not the charts) also covers ukulele and charango.

## Step 2 — Delete

Cut, with the reason. Anything here can come back if the 10% rule says so.

- **Dexie** → a ~60-line IndexedDB wrapper (two stores: `songs`, `settings`).
- **vite-plugin-pwa / Workbox** → a hand-written service worker plus an 18-line build plugin that injects the precache list.
- **Router, state library, CSS framework, icon library** → tab state in `App`, React state, one stylesheet, inline SVG.
- **Bundled CORS proxy** → none. You can set an optional proxy URL.
- **Storing fuller source versions alongside the baseline** → cut. "Most Complete" comes from theory. *(Candidate for the 10% add-back.)*
- **Multi-instrument UI** → cut. The `Instrument` interface and the generic `ChordDiagram` remain, so a ukulele is a new data file only.
- **Accounts, sync, cloud backup, tempo detection, audio playback** → cut.
- **Per-song alignment mode** → one global toggle (it's a feel preference, not a song property).
- **Cloud reading service for photos** → cut. It needs accounts and a server. Reading happens on the phone.
- **Handwriting in photos** → cut. Printed text only.

## Step 3 — What survived (simplified)

```
src/
  lib/theory/chord.ts        parse / spell / transpose chords
  lib/theory/key.ts          key detection, degrees, starting-chord modes A & B
  lib/theory/arrangement.ts  Simple / Normal / Most Complete derivation
  lib/parse/chart.ts         text → lines + sections (chord-over-lyrics, ChordPro, inline [C], solfège)
  lib/parse/importer.ts      HTML → candidate versions → simplest baseline; fetch chain
  lib/ocr/                   photo → cleaned image → words → chords-over-lyrics text → songs (lazy-loaded)
  lib/strum.ts               strum patterns, tempo, per-section overrides
  lib/sections.ts            chorus references + jump/return decisions
  lib/nudge.ts               character-snap and beat-grid movement
  lib/tuner/pitch.ts         autocorrelation pitch detection + note/cents
  lib/tuner/tunings.ts       Standard, Drop D, Half-Step Down, Open G, Open D, DADGAD
  lib/match.ts               offline same-chord / key / progression matching
  lib/catalog.ts             discover catalog
  lib/db.ts                  IndexedDB wrapper
  lib/song.ts                song model + view pipeline
  instruments/               Instrument interface + guitar voicings
  components/                React views
public/sw.js                 offline service worker
```

### Data model (one record per song)

```ts
Song {
  id, title, artist, sourceUrl?, createdAt, updatedAt,
  lines: Line[]                     // kind: lyric | section | text | blank
  prefs: { arrangement, transpose, startChord?, startMode },
  strum?: StrumPrefs                // pattern, tempo, per-section overrides
}
Line { id, kind, text, chords: { chord, col, beat }[] }
```

The view pipeline is pure: `baseline chords → arrangement → (starting chord | transpose) → spelling`. Nudges edit `col` and `beat` on the stored line, so they survive every view change.

### Layout

One stylesheet with an orientation media query. Portrait: the chart is full width, with tools below it and a bottom tab bar. Landscape: the chart is on the left with a side panel on the right, and the tab bar moves to a slim top bar. In landscape the strum pattern is reduced to a slim arrow row.

### Photo import (simplified)

Reading runs on the phone: a cleanup step whitens bleed-through, then tesseract.js (Spanish) returns words with positions. Chords are placed over the words beneath them, and common misreads are fixed on chord lines only. The result is rebuilt as chords-over-lyrics text and sent through the existing text importer, so there is no second song parser. Pages with several songs are split at numbered titles or large title text.

## Step 4 — Cycle time

Phase 1 shipped in four verified increments: theory and parsing engine, then tuner/storage/matching, then UI and PWA shell, then automation. Each one passed typecheck and tests before its commit.

## Step 5 — Automation

- `npm run verify`: typecheck, unit tests (theory, parser, importer, nudging, chorus jumps, tuner, storage, matching, voicings), and a production build.
- `npm run e2e`: Playwright against the built app. Covers portrait and landscape layout, versions, transpose, both starting-chord modes, both nudge modes with persistence, the chorus jump, the tuner, and offline launch.
- `npm run ship -- "<conventional message>"`: verify, then commit. Refuses non-conventional messages.
- CI (`.github/workflows/ci.yml`) runs verify and e2e on every push.

## Runtime dependencies

- **tesseract.js** (approved, the one new runtime dependency). Why: photos are read on the device, with no server, no accounts and no upload, and it works offline. It is lazy-loaded, so the main bundle doesn't grow. The Spanish model and worker files are self-hosted under `ocr/`, about 6 MB on first use. The service worker caches them in a separate cache that survives app updates.

## 10% rule: added back after cutting

- **Chord complexity tie-break in version picking.** "Fewest distinct chords" alone couldn't tell `G D Em` from `Gmaj7 Dsus4/F# Em9`.
- **`ignoreVary` in the service worker.** The hand-written worker missed cached assets when a host sends `Vary: Origin`. Found by the offline e2e check.
- **Other ways to play a chord** (`src/instruments/options.ts`). No new chord tables. The easy and one-finger versions are searched from each instrument's tuning, and the "moved up the neck" versions reuse the instrument's own open shapes, sliding them up and turning the open strings into a barre. Kept as one small module working on any instrument with a tuning.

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
| Finding songs in the library | A search that matches only titles misses songs remembered by a lyric, a chord or a songbook number. | One search box for title, lyrics snippet, labels, artist, songbook, `#13` and chords, ignoring accents, capitals and punctuation. The same search serves the library and the setlist picker. |
| Duplicate songs | Saving the same chart twice clutters the list. Exact matching misses transposed copies and copies with a verse missing. | Compare lyrics (word 3-grams, the larger of overlap and containment), with title as a secondary signal. At 80% alike, warn and let the owner choose. Nothing is dropped silently. |
| Details online | Lookups can reveal what is being sung, and an automatic lookup would send songs out unasked. | Lookup runs only when the owner taps *Find details online*, and sends only the title and artist. Apple's catalogue, then MusicBrainz. No account; disabled offline. |
| Setlists | A service needs songs in order, but automatic advance could jump the leader to the wrong song mid-service. | An ordered list reordered with ▲ ▼. The next-song prompt waits for a tap. Each song keeps its own key, version and strumming. |
| Photo chord reading | A songbook's `F#m` was read as `Fam7`. | Glyph shape separates a full-height # from a small raised ⁷, the chart's key breaks ties, and guessed chords are listed for review before saving. |
| Song catalog | A large built-in library is wanted, but most modern songs are copyrighted and can't be shipped. Bulk-scraping chord sites was the obvious shortcut. | Ship only public-domain or openly licensed songs, with the rights recorded per song. Doubtful songs are prepared but held back in `catalog-review/` for the owner to decide. Modern songs are added by the player for personal use. |
| Favorites | Long lists and search results bury the songs a player uses most. | ☆/★ on every song. Favorites are listed first in every group and in search results. |
| Collect mode | Opening the app for each song from a site is slow when a player gathers a set. | Send and Collect bookmarks can queue songs for review (`src/lib/collect.ts`). Nothing is saved until *Save all*, which runs the duplicate check. |
| Whole songbook scan | Photographing a songbook one song at a time is slow, and songs run across page breaks. | Pages are read one at a time in the background with one reused reader. Songs continuing across pages are joined, missing numbers are hinted, and review cards show page numbers. |
| Quena key | A quena's key depends on the maker, so a fixed tuning is wrong for some. | *Find my quena's key*: play with every hole covered and the app sets the key. The 15-note fingering chart is a guide only. |
| Voice | A singer needs to know if a song suits their voice, and whether a sung note fits the chord. | A one-time range finder, then per song *Find my key* (a move from −6 to +6 semitones) and a sing check with three ways to hear the chords. The microphone is used only on tap. |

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

The tuner (not the charts) also covers ukulele and charango. Piano, quena and the any-note finder use the same pitch detector with their own advice.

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
- **Drag-and-drop setlist reordering** → ▲ ▼ buttons instead. Dragging is fiddly on a phone.
- **Automatic background lookups** → lookups run only on tap, so songs are never sent anywhere unasked.
- **Automatic setlist advance** → the next-song prompt waits for a tap. The app never jumps on its own.
- **Bundling modern copyrighted songs** → cut. Only public-domain or openly licensed songs ship. Players add their own copies, which stay on their device.
- **Scraping chord sites in bulk** → cut. Catalog charts come from open sources, or are written for the app.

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
  lib/tuner/quena.ts         quena key detection and 15-note fingering chart
  lib/collect.ts             collect queue (settings store, deduplicated)
  lib/voice.ts               steady sung notes, range, best move, note fit
  lib/synth.ts               soft chords for the sing check
  lib/match.ts               offline same-chord / key / progression matching
  lib/catalog.ts             discover catalog
  lib/library.ts             search, grouping and label filters (shared with the setlist picker)
  lib/dupes.ts               lyric-based duplicate scoring
  lib/lookup.ts              online details, only on tap
  lib/setlist.ts             setlist store and playback order
  lib/db.ts                  IndexedDB wrapper
  lib/song.ts                song model + view pipeline
  instruments/               Instrument interface + guitar voicings
  components/                React views
public/catalog/en.json       song catalog, English (lazy-loaded)
public/catalog/es.json       song catalog, Spanish (lazy-loaded)
public/sw.js                 offline service worker (caches the catalog too)
catalog-review/              doubtful songs and copyright lists (never served)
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

Organizing fields (songbook and number, genre, album, year, labels) are stored on the song. Setlists live in their own store, added in database version 2; the upgrade keeps existing songs. Collected songs wait in the settings store as `collect:<id>` entries, so they need no database upgrade. The voice range is stored there too.

### Layout

One stylesheet with an orientation media query. Portrait: the chart is full width, with tools below it and a bottom tab bar. Landscape: the chart is on the left with a side panel on the right, and the tab bar moves to a slim top bar. In landscape the strum pattern is reduced to a slim arrow row. In setlist playback, portrait shows Previous and Next song; landscape keeps only ◀ and Next ▶ in the playbar.

### Photo import (simplified)

Reading runs on the phone: a cleanup step whitens bleed-through, then tesseract.js (Spanish) returns words with positions. Chords are placed over the words beneath them, and common misreads are fixed on chord lines only. The result is rebuilt as chords-over-lyrics text and sent through the existing text importer, so there is no second song parser. Pages with several songs are split at numbered titles or large title text. Glyph shapes separate a full-height # from a small raised ⁷ (`src/lib/ocr/marks.ts`), and a chord's key breaks ties.

Whole-songbook scans (`SongbookScan.tsx`) read one page at a time with one reused reader (`createPageReader` in `reader.ts`). `splitBook` joins songs that run across pages, `numberGaps` hints at missing song numbers, and review cards (`PhotoReview.tsx`) show the page numbers.

### Library, duplicates, setlists and lookup (simplified)

- One search function (`src/lib/library.ts`) serves the Songs list and the setlist song picker.
- Duplicates (`src/lib/dupes.ts`) compare lyrics, not layout: word 3-grams, taking the larger of overlap and containment so a copy missing a verse still counts. Transposed copies match. Title is a secondary signal. Threshold: 80%.
- Find details online (`src/lib/lookup.ts`) runs only when the owner taps. It sends the title and artist, and nothing else, to Apple's catalogue (iTunes Search, US and Mexico stores, JSONP fallback if the browser blocks it), then to MusicBrainz. Only empty fields are filled unless "Replace what's there" is ticked.
- Setlists (`src/lib/setlist.ts`) entries point at saved songs, so each song keeps its own key, version and strumming. Deleting a song removes it from every setlist.

### Collect queue (simplified)

- The Send and Collect bookmarks can queue songs instead of opening each one. The Collect bookmark adds `#collect=` to the address (`src/lib/handoff.ts`), so the page it opens and an app tab already open never overwrite each other.
- Each queued song is a settings entry `collect:<id>`. The id is the source URL plus a hash of the chart text, so the same page sent twice is queued once.
- `CollectQueue.tsx` lists the songs for review: edit the title or artist, remove, then *Save all*, which runs the duplicate check.

### Voice (simplified)

- `voice.ts` turns pitch readings into steady sung notes, the sung range and the best move. Moves are limited to −6…+6 semitones. `bestTranspose` returns the closest fit and how many notes stay outside the range.
- The sing check (`SingCheck.tsx`) classifies each sung note against the chord: chord tone, in the key, or outside.
- `synth.ts` plays the chords softly for *App plays the chords*. The microphone (`useMic.ts`) opens only on tap, and the screen wake lock stays on while the view is open.

### Song catalog (simplified)

- One JSON file per language: `public/catalog/en.json` (427 songs) and `es.json` (56). The Catalog loads its file only when it opens. The service worker keeps it in its own cache, so it works offline after the first open and refreshes in the background.
- Each song records its `rights` (`public-domain`, `CC0-1.0`, or `CC-BY-3.0` with the credit shown) and a `rightsNote`.
- English comes from the ChurchApps WorshipCommonsContent public-domain and CC folders (chords from the source) and from dsmithco/worship-chordpro public-domain hymns. Spanish texts, music and translators are all public domain, taken from the hymnal data at github.com/A16016344/himnariop. Its chord charts were written for the app and are marked "Chords: The Chord Caddie". Chords sit at the start of phrases, not syllable-exact; players nudge them with *Edit chords*.
- Adding a catalog song to *my songs* goes through the duplicate check. It sets the songbook to "Catalog", the artist to the words author, and the labels from the tags.
- Doubtful songs and the copyright lists stay in `catalog-review/`, outside `public/`. See [catalog-review/README.md](../catalog-review/README.md).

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

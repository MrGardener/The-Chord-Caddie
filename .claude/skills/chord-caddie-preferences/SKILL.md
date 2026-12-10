---
name: chord-caddie-preferences
description: Standing preferences and workflow rules for The Chord Caddie guitar PWA. Load before any planning, coding, review or commit in this repository, and update it whenever the owner gives a new reusable instruction.
---

# The Chord Caddie — Owner Preferences

Owner of every requirement and scope decision: **the user**. Never attribute a requirement to a team or department.

## Product focus
- Beginner and everyday guitarists first. Every feature must make playing easier *right now*.
- Songs are organized by labels, songbook and number, artist and genre. Setlists serve church services: a named list with a date and note, played in order, each song keeping its own key and strumming.
- Offline-first installable PWA that works in portrait and landscape.
- Guitar only for now. Keep `src/instruments/types.ts` as the seam for other instruments, and don't build other instruments speculatively.
- A large built-in catalog of Christian songs in English and Spanish, from old hymns to new. Only public-domain or openly licensed songs ship.
- Plain, friendly UI wording. Explain theory terms in one short line (example: "Fit to new key" rather than "reharmonize").
- Strumming stays beginner-first: the easiest pattern is listed first, the click sound is off by default, and a new song starts with All downs unless the chart names a rhythm (ritmo, rhythm, vals, waltz, 6/8, balada).

## Locked decisions (don't re-ask)
1. Stack: TypeScript + React + Vite, IndexedDB, service worker, Web Audio autocorrelation tuner.
2. Importer: the owner's main goal is to pull any requested song off the site it lives on. Main path: the **Send to Chord Caddie** page button (reads the page the owner is viewing), plus Android share sheet, clipboard (iPhone Home Screen app), paste, and URL fetch for sites that allow it. Pick the simplest version as the baseline, then derive Simple / Normal / Most Complete.
3. Key transposition plus starting chord with two modes: **A: Move everything** (parallel shift) and **B: Fit to new key** (key-aware substitutions).
4. Chord nudging with both **Character snap** and **Beat grid**, behind a toggle. Positions persist per song.
5. Tuner: Standard, Drop D, Half-Step Down, Open G, Open D, DADGAD. Shows note, string, cents needle and string lock.
6. Auto-scroll with pause/resume/speed. Smart chorus: jump **up** to a chorus written only once, then return. Scroll **down** normally when choruses are written out.
7. Offline "songs you can already play" matching, plus a separate online "Find more songs" panel.
8. Duplicates: a new song at 80% or more alike to a saved one (compared by lyrics) warns, and the owner chooses: don't add, replace the old one (keeping its key, labels and setlist places), or keep both. Never discard silently.
9. Online details (cover, album, year, genre, preview) only when the owner taps *Find details online*. Send only the title and artist.
10. Song catalog: ship only public-domain or openly licensed songs, with `rights` recorded per song. Songs with doubtful rights stay fully prepared in `catalog-review/`, with owner references, for a later owner decision. They are not dropped. Modern copyrighted songs are added by the player for personal use and stay on the device.
11. Favorites: ☆/★ on every song. Favorites are always listed first inside every group and in search results.

## Workflow: the 5 Steps, in strict order, for every subsystem
1. Make requirements less dumb: challenge each against real beginner use and record the user as the owner.
2. Delete parts and processes. Apply the 10% rule: if nothing ever needs adding back, not enough was cut.
3. Simplify and optimize only what survived.
4. Accelerate: small, verifiable increments.
5. Automate last: `npm run verify`, `scripts/ship.sh "<conventional message>"`, CI.

Record cuts and simplifications in `docs/ARCHITECTURE.md`.

## Hygiene (hard rules)
- Never mention AI, assistants, language models, or generated code in any file, comment, commit message, UI text or doc.
- Commit only after `npm run verify` passes, using conventional commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`, `refactor:`).
- No commit trailers that name tools or assistants. Commits in this repo are authored as `MrGardener`.
- Prefer zero new runtime dependencies. Justify any addition in `docs/ARCHITECTURE.md`.

## Keeping this file current
Whenever the owner gives an instruction, check whether it is reusable (a preference, a recurring feature pattern, a naming or style rule, a workflow change). If it is, add it to the right section here in the same change set, and mention the update in the commit message (`docs(skill): ...`). One-off task details don't belong here.

## Playing layout
- Landscape song view = lyrics and chords only, full screen, plus the minimum play controls (scroll, speed) floating in a corner. Title, version/key tools, diagrams, matches and editing live in portrait.
- The screen must never lock while a song or the tuner is open (Screen Wake Lock). Any new hands-busy screen needs it too.
- In landscape, tapping the song pauses / continues scrolling.
- In landscape the strum pattern shrinks to a slim arrow row. Tempo, pattern editing and the other strum controls stay in portrait.
- Pressing Scroll counts in first (configurable, default 5 s) so the player can get ready before the first line moves.

## Learning chords
- The owner is learning guitar, ukulele and charango. Diagrams must explain themselves: finger numbers in every dot (1 index … 4 pinky), a "How to read a chord diagram" guide, and step-by-step instructions in words (`describeShape`).
- Every chord offers **other ways to play** it on every instrument (`src/instruments/options.ts`): the usual shape, an easy version (fewer fingers; guitar may skip low strings), a one-finger version (one fingertip, or the index finger flat across strings "like a little bridge"), and open shapes moved up the neck (G shape 2 frets up = A, with the index finger as a barre where the open strings were). A "One-finger chords" list and a "Moving a shape up the neck" explainer live in the Chords tab.
- Fingering rules (`src/instruments/fingers.ts`): separate fingers in fret order; barre only when a shape needs it and no open string lies under it; one finger per fret over a barre.
- Sing-along guidance is wanted: the owner sings while playing, so keep the voice tools (range finder, *Find my key*, sing check) easy to reach from a song, and keep their wording plain.

## Tuner
- The owner plays a charango (10 strings in 5 pairs). Chord diagrams exist for guitar, ukulele and charango (shapes found from the tuning by `src/instruments/search.ts`; charango drawn as paired lines).
- Instruments: guitar, ukulele (standard high G, low G, baritone, D) and charango (G C E A E, octave-paired middle course). The owner plays more than guitar: chord charts and diagrams for ukulele/charango are a likely next request (the `Instrument` interface is the seam).
- The tuner must feel steady: Kalman-smoothed cents, one-off readings ignored, string changes confirmed, in-tune hysteresis, and plain advice ("tighten the peg a little / more", "loosen…").
- The owner plays guitar and quena. The quena's key is unknown, so use the "Find my quena's key" pattern (play with every hole covered, the app sets the key) rather than assuming one.

## Song sources
- The owner imports Spanish-language charts (for example acordes.lacuerda.net). Keep the parser fluent in Spanish headings (Estrofa, Coro, Puente, Precoro, Final, Roman numerals) and in site quirks such as dashed chords (`D--D`, `Sol-Do-Sol`, `Sol - Re - Mim`) and notes written after the chords.
- The owner plays from a printed Spanish hymnal or songbook with several numbered songs per page, photographed with a phone. Charts use Do Re Mi chord names (Do Re Mi Fa Sol La Si, Lam, Re7, Sol#m7, the songbook spelling `Fam#` = F#m, superscript ⁷). Optional chords sit in parentheses.
- Photos of the songbook are private and are never committed. Tests use made-up lyrics.
- Chorus rule: the FIRST `(Coro)` is where the chorus is written out. Any LATER `(Coro)` (at the end of a lyric line, or alone on a line) means go back to the first one and play it again. Auto-scroll jumps up and returns.
- Imports are never perfect: every saved song must stay fully editable (rename, delete or add chords in the chart, and edit as text).
- The owner prefers batch flows: collecting several songs into one review queue, and scanning a whole songbook page after page, over one song at a time.

## Preference log
- Wants work executed directly, without re-asking decisions that are already locked.
- Wants explicit, numbered, step-by-step instructions for anything done on the phone (Android Chrome).
- Wants big features planned with them and asked about first: "Plan, ask and then execute."
- Wants role-based work: planning and review → implementation → tests → review → skill update.
- No cloud accounts yet (no Cloudflare). Prefer solutions that need no server. A personal download relay plus batch import is deferred until they want an account.
- Never build bot-check or captcha circumvention. Reading the page the owner is already viewing is the accepted route.
- Verification means real checks: unit tests for logic and browser checks (`npm run e2e`) for layout, scrolling and offline behaviour.
- Wants the catalog kept legal to ship, but doubtful songs documented for a later decision rather than deleted.

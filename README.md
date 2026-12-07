# The Chord Caddie

An offline-first chord chart app for beginner and everyday guitarists. It installs as an app on your phone, tablet or computer, works in portrait and landscape, and keeps every saved song on your device.

## What it does

- **Add songs:** paste a song page URL, the chart text (chords above lyrics or ChordPro), or the page source. If a page has several versions, the simplest one is kept.
- **Three versions of every song:** *Simple* (open major/minor chords), *Normal* (as usually played), and *Most Complete* (7ths, slash chords, extensions).
- **Change key:** move the song up or down, or pick the chord you want to start on, then choose:
  - **A: Move everything.** Every chord moves by the same amount, so it's the same song at a different pitch.
  - **B: Fit to new key.** Your chosen chord keeps its job, and the other chords are swapped for ones that belong with it. You can see exactly what changed.
- **Move chords left or right:** tap *Move chords*, tap a chord, then use ◀ ▶ (or the arrow keys). Choose *Letters* to move one character at a time, or *Beats* to snap to a beat grid. Positions are saved per song.
- **Auto-scroll:** play, pause and change speed. When a song says `[Chorus]` without writing it out again, the view jumps back up to the chorus and returns afterwards. If the chorus is written out each time, it just keeps scrolling down.
- **Tuner:** uses the microphone. Shows the note, the string, and a sharp/flat needle, and you can lock a string. Tunings: Standard, Drop D, Half-Step Down, Open G, Open D, DADGAD.
- **Songs you can already play:** other saved songs that use the same chords or a related key.
- **Find more songs (online):** well-known songs that pair with the current one. Search for the chart, then import it to play offline.

## Install on your phone

Each push to `main` publishes the app to GitHub Pages. To turn it on once: **Settings → Pages → Build and deployment → Source: GitHub Actions**, then re-run the *Deploy to GitHub Pages* workflow. Open the Pages address on your phone and choose **Add to Home Screen** (iPhone: Share menu; Android: browser menu → Install app).

## Develop

```bash
npm install
npm run dev        # local server
npm run verify     # typecheck + unit tests + production build
npm run e2e        # browser checks: layouts, chorus jump, nudging, offline launch
npm run ship -- "feat: describe the change"   # verify, then commit
```

Some song sites block downloads from other pages. In that case, copy the chart or the page source and paste it in, or set your own proxy under *Add → Advanced*.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the data model and design decisions.

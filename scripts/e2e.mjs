// End-to-end checks on the built app: layouts, versions, starting chord, nudging, chorus jump, offline.
// Usage: npm run e2e  (builds first)
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

import { chromium } from './playwright.mjs';
const PORT = 4179;
const URL = `http://localhost:${PORT}/`;
mkdirSync('test-results', { recursive: true });

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe', detached: true });
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => String(d).includes(String(PORT)) && resolve());
  server.on('exit', (c) => reject(new Error('preview exited ' + c)));
});

let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : ' — ' + detail}`);
  if (!ok) failures++;
};
const box = (page, sel) => page.locator(sel).first().boundingBox();

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  // Count screen wake lock requests (headless browsers have no real screen to keep on).
  await ctx.addInitScript(() => {
    window.__wakeLocks = 0;
    Object.defineProperty(navigator, 'wakeLock', {
      value: { request: async () => { window.__wakeLocks++; return { released: false, release: async () => {}, addEventListener() {} }; } },
    });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL);

  // Portrait
  await page.getByRole('button', { name: 'Try the practice song' }).click();
  await page.waitForSelector('.chart .chord');
  check('keeps the screen on while a song is open', (await page.evaluate(() => window.__wakeLocks)) >= 1);
  const [tabs, chart, side] = await Promise.all([box(page, '.tabs'), box(page, '.chart'), box(page, '.side')]);
  check('portrait: tabs at the bottom', tabs.y > 700, JSON.stringify(tabs));
  check('portrait: side panel below the chart', side.y > chart.y, JSON.stringify({ chart, side }));
  await page.screenshot({ path: 'test-results/portrait.png' });

  // Versions
  const firstVerseChord = () => page.locator('.chart .line').nth(1).locator('.chord').first().textContent();
  await page.getByRole('radio', { name: 'Most Complete' }).click();
  check('most complete adds sevenths', (await firstVerseChord()) === 'Gmaj7', await firstVerseChord());
  await page.getByRole('radio', { name: 'Simple' }).click();
  check('simple shows open triads', (await firstVerseChord()) === 'G', await firstVerseChord());

  // Key and starting chord
  await page.getByRole('button', { name: 'Key up' }).click();
  check('transpose up one semitone', (await firstVerseChord()) === 'Ab', await firstVerseChord());
  await page.locator('select').first().selectOption('Em');
  await page.getByRole('radio', { name: 'B: Fit to new key' }).click();
  const hint = await page.locator('.mode-hint').textContent();
  check('mode B fits to the chosen chord', hint.includes('fitted to Em') && (await firstVerseChord()) === 'Em', hint);
  await page.getByRole('radio', { name: 'A: Move everything' }).click();
  check('mode A moves everything', (await firstVerseChord()) === 'E', await firstVerseChord());
  await page.getByRole('button', { name: 'Reset' }).click();

  // Nudging in both modes, persisted
  await page.getByRole('button', { name: 'Edit chords' }).click();
  const target = page.locator('.chart .line').nth(1).locator('.chord').nth(1);
  const before = await target.evaluate((e) => e.style.left);
  await target.click();
  await page.getByRole('button', { name: 'Move chord right' }).click();
  await page.getByRole('button', { name: 'Move chord right' }).click();
  const afterChar = await target.evaluate((e) => e.style.left);
  check('letter mode moves two characters', parseInt(afterChar) === parseInt(before) + 2, `${before} → ${afterChar}`);
  await page.getByRole('radio', { name: 'Beats' }).click();
  check('beat grid shows ticks', (await page.locator('.chart .tick').count()) > 0);
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('radio', { name: 'Letters' }).click();
  // Wait until the move is stored, then reload.
  await page.waitForFunction(async (col) => {
    const db = await new Promise((r) => { const q = indexedDB.open('chord-caddie'); q.onsuccess = () => r(q.result); });
    const songs = await new Promise((r) => { const q = db.transaction('songs').objectStore('songs').getAll(); q.onsuccess = () => r(q.result); });
    db.close();
    return songs[0]?.lines[1].chords[1].col === col;
  }, parseInt(afterChar));
  await page.reload();
  await page.locator('.song-item', { hasText: 'Porch Light' }).click();
  const persisted = await page.locator('.chart .line').nth(1).locator('.chord').nth(1).evaluate((e) => e.style.left);
  check('nudge persists after reload', persisted === afterChar, persisted);

  // Fixing a saved song: delete, change and add chords, then edit as text
  await page.getByRole('button', { name: 'Edit chords' }).click();
  const verse = page.locator('.chart .line').nth(1);
  const chordsOf = async (loc) => (await loc.locator('.chord').allTextContents()).join(' ');
  const answers = [];
  page.on('dialog', (d) => d.accept(answers.shift()));
  await verse.locator('.chord').nth(1).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  check('delete a chord', (await chordsOf(verse)) === 'G', await chordsOf(verse));
  const lyric = verse.locator('.lyric');
  const lb = await lyric.boundingBox();
  answers.push('D7');
  await lyric.click({ position: { x: lb.width * 0.6, y: lb.height / 2 } });
  check('tap above a word adds a chord', (await chordsOf(verse)) === 'G D7', await chordsOf(verse));
  await verse.locator('.chord').nth(1).click();
  answers.push('Bm');
  await page.getByRole('button', { name: 'Change' }).click();
  check('change a chord', (await chordsOf(verse)) === 'G Bm', await chordsOf(verse));
  answers.push('Hello');
  await verse.locator('.chord').nth(1).click();
  await page.getByRole('button', { name: 'Change' }).click();
  check('rejects a name that is not a chord', (await chordsOf(verse)) === 'G Bm', await chordsOf(verse));
  answers.push(undefined); // dismiss the "not a chord" message
  await page.getByRole('button', { name: 'Edit as text' }).click();
  const textBox = page.getByLabel('Song text');
  const text = await textBox.inputValue();
  await textBox.fill(text.replace('[Intro]\nG   D   Em   C\n\n', '').replace('Bm', 'A'));
  await page.getByLabel('Artist').fill('My Band');
  await page.getByRole('button', { name: 'Save text' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  const firstSection = await page.locator('.chart .section').first().innerText();
  check('edit as text removes lines and fixes chords', /verse/i.test(firstSection) && (await chordsOf(page.locator('.chart .line').nth(0))) === 'G A', firstSection);
  check('edit as text updates the artist', (await page.locator('.song-head p').innerText()) === 'My Band');
  await page.reload();
  await page.locator('.song-item', { hasText: 'Porch Light' }).click();
  check('edits are saved', (await chordsOf(page.locator('.chart .line').nth(0))) === 'G A');

  // Count-in before scrolling
  const chartTop = () => page.locator('.chart').evaluate((el) => el.scrollTop);
  await page.getByLabel('Start after').selectOption('2');
  await page.locator('.chart').evaluate((el) => (el.scrollTop = 0));
  await page.getByRole('button', { name: 'Start scrolling' }).click();
  check('count-in shows the seconds left', (await page.locator('.count-in span').innerText()) === '2');
  await page.waitForTimeout(1200);
  check('no scrolling during the count-in', (await chartTop()) === 0, String(await chartTop()));
  await page.getByRole('button', { name: 'Pause scrolling' }).waitFor({ timeout: 3000 });
  await page.waitForTimeout(800);
  check('scrolling starts after the count-in', (await chartTop()) > 0, String(await chartTop()));
  await page.getByRole('button', { name: 'Pause scrolling' }).click();
  await page.getByRole('button', { name: 'Start scrolling' }).click();
  await page.getByRole('button', { name: 'Cancel count-in' }).click();
  await page.waitForTimeout(2500);
  check('pressing during the count-in cancels it', await page.getByRole('button', { name: 'Start scrolling' }).isVisible());
  await page.reload();
  await page.locator('.song-item', { hasText: 'Porch Light' }).click();
  check('count-in setting is remembered', (await page.getByLabel('Start after').inputValue()) === '2');
  await page.getByLabel('Start after').selectOption('0');

  // Smart chorus: bare [Chorus] jumps up, then returns
  const refTop = await page.locator('.section.ref').evaluate((e) => e.offsetTop);
  await page.locator('.chart').evaluate((el, top) => (el.scrollTop = top - el.clientHeight * 0.3 - 30), refTop);
  await page.getByRole('button', { name: 'Faster', exact: true }).click();
  await page.getByRole('button', { name: 'Start scrolling' }).click();
  const note = await page.locator('.jump-note').textContent({ timeout: 8000 }).catch(() => '');
  check('auto-scroll jumps up to the chorus', note.includes('Back to Chorus'), note);
  const scrolledUp = await page.locator('.chart').evaluate((el, top) => el.scrollTop < top - el.clientHeight, refTop);
  check('view moved above the reference', scrolledUp);
  await page.getByRole('button', { name: 'Pause scrolling' }).click();

  // Landscape
  await page.setViewportSize({ width: 844, height: 390 });
  const hidden = async (sel) => !(await page.locator(sel).first().isVisible());
  check('landscape: only lyrics and chords (no tabs, title, tools, panel)',
    (await hidden('.tabs')) && (await hidden('.song-head')) && (await hidden('.tools')) && (await hidden('.side')));
  const lChart = await box(page, '.chart');
  check('landscape: chart fills the screen', lChart.height >= 385 && lChart.width >= 840, JSON.stringify(lChart));
  check('landscape: play button stays, edit button moves to portrait',
    (await page.getByRole('button', { name: 'Start scrolling' }).isVisible()) && (await hidden('.portrait-only')));
  await page.screenshot({ path: 'test-results/landscape.png' });
  await page.getByRole('button', { name: 'Start scrolling' }).click();
  await page.getByRole('button', { name: 'Pause scrolling' }).waitFor({ timeout: 3000 });
  await page.locator('.chart').click({ position: { x: 300, y: 150 } });
  check('landscape: tap the song to pause', await page.getByRole('button', { name: 'Start scrolling' }).isVisible());
  check('landscape: pause is confirmed on screen', (await page.locator('.jump-note').innerText()).includes('Paused'));
  await page.locator('.chart').click({ position: { x: 300, y: 150 } });
  check('landscape: tap again to continue', await page.getByRole('button', { name: 'Pause scrolling' }).isVisible());
  await page.getByRole('button', { name: 'Pause scrolling' }).click();
  check('landscape: scrolling goes full screen', await page.evaluate(() => !!document.fullscreenElement));
  await page.evaluate(() => document.exitFullscreen()); // a phone leaves full screen when turned upright
  await page.setViewportSize({ width: 390, height: 844 });
  check('portrait: everything comes back', (await page.locator('.tools').isVisible()) && (await page.locator('.tabs').isVisible()));
  await page.getByRole('button', { name: /Songs/ }).click();
  await page.setViewportSize({ width: 844, height: 390 });
  check('landscape outside a song: tabs on top', (await box(page, '.tabs')).y < 10);

  // Chord diagrams for other instruments (portrait: the panel lives there)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.song-item', { hasText: 'Porch Light' }).click();
  const fretsOf = () => page.locator('.diagram').first().locator('line.string').count();
  check('guitar diagrams have six strings', (await fretsOf()) === 6);
  await page.getByLabel('Chord shapes for').selectOption('ukulele');
  check('ukulele diagrams have four strings', (await fretsOf()) === 4);
  await page.getByLabel('Chord shapes for').selectOption('charango');
  check('charango diagrams show five pairs (10 strings)', (await fretsOf()) === 10);
  await page.locator('.side').screenshot({ path: 'test-results/charango.png' });
  await page.reload();
  await page.locator('.song-item', { hasText: 'Porch Light' }).click();
  check('diagram instrument is remembered', (await page.getByLabel('Chord shapes for').inputValue()) === 'charango');
  await page.getByLabel('Chord shapes for').selectOption('guitar');
  check('diagrams show finger numbers', (await page.locator('.side .diagram .finger').count()) > 0);

  // Chords section: open a song chord, read the steps, switch instrument
  await page.locator('.side .diagram-btn').first().click();
  const heading = await page.locator('.chord-card h3').innerText();
  check('tapping a song chord opens how to play it', heading === 'How to play G on the guitar', heading);
  await page.locator('.how-to-read summary').first().click();
  check('diagram legend explains the symbols', (await page.locator('.how-to-read').first().innerText()).includes("don't play"));
  await page.getByRole('group', { name: 'Root' }).getByRole('button', { name: 'D', exact: true }).click();
  const steps = await page.locator('.steps li').allTextContents();
  check('step-by-step fingers for D', steps[0] === 'Index finger (1): 2nd fret of the G string' && steps.some((x) => x.includes("Don't play")), steps.join(' | '));
  await page.getByRole('group', { name: 'Type' }).getByRole('button', { name: 'Minor' }).click();
  check('picker builds Dm', (await page.locator('.chord-card h3').innerText()) === 'How to play Dm on the guitar');
  await page.screenshot({ path: 'test-results/chords.png', fullPage: true });

  // Other ways to play: easy, one finger, shapes moved up the neck
  await page.getByRole('group', { name: 'Type' }).getByRole('button', { name: 'Major' }).click();
  await page.getByRole('group', { name: 'Root' }).getByRole('button', { name: 'A', exact: true }).click();
  const ways = await page.getByRole('group', { name: 'Ways to play A' }).locator('.way span').allTextContents();
  check('A shows other ways, including the G shape moved up', ways[0] === 'Usual way' && ways.includes('G shape, 2 frets up'), ways.join(' | '));
  await page.locator('.way', { hasText: 'G shape, 2 frets up' }).click();
  const moved = await page.locator('.chord-card').innerText();
  check('moved shape explains the barre', moved.includes('lay it flat across the 2nd fret') && moved.includes('where G had open strings'), moved);
  await page.locator('.how-to-read.moving summary').click();
  check('moving shapes explainer shows G to A', (await page.locator('.moving .diagram').count()) === 2);
  await page.locator('.one-finger .diagram-btn', { hasText: 'Am' }).first().click();
  const one = await page.locator('.chord-card').innerText();
  check('one-finger chords open their one-finger way', one.includes('How to play Am') && one.includes('like a little bridge'), one);
  await page.screenshot({ path: 'test-results/ways.png', fullPage: true });
  await page.locator('.chords-view select').selectOption('charango');
  const ch = await page.locator('.steps li').allTextContents();
  check('charango steps talk about pairs', ch.some((x) => x.includes('pair')), ch.join(' | '));
  await page.locator('.chords-view select').selectOption('guitar');
  await page.getByRole('button', { name: /Songs/ }).click();
  await page.getByRole('button', { name: /Songs/ }).click();

  // Tuner: guitar, ukulele and charango
  const locksBefore = await page.evaluate(() => window.__wakeLocks);
  await page.getByRole('button', { name: /Tuner/ }).click();
  await page.waitForSelector('.tuner');
  check('keeps the screen on while tuning', (await page.evaluate(() => window.__wakeLocks)) > locksBefore);
  const tuningCount = () => page.getByLabel('Tuning').locator('option').count();
  const stringCount = () => page.locator('.string-btn').count();
  check('tuner: six guitar tunings', (await tuningCount()) === 6 && (await stringCount()) === 6);
  await page.getByLabel('Instrument').selectOption('ukulele');
  check('tuner: ukulele has four tunings and four strings', (await tuningCount()) === 4 && (await stringCount()) === 4);
  check('tuner: ukulele standard is G C E A', (await page.locator('.string-btn').allTextContents()).join(' ') === 'G4 C4 E4 A4');
  await page.getByLabel('Instrument').selectOption('charango');
  check('tuner: charango strings', (await page.locator('.string-btn').allTextContents()).join(' ') === 'G4 C5 E5 E4 A4 E5');
  const instruments = await page.getByLabel('Instrument').locator('option').allTextContents();
  check('tuner: six instruments in order', instruments.join('|') === 'Guitar|Ukulele|Charango|Piano|Quena|Any instrument', instruments.join('|'));
  await page.getByLabel('Instrument').selectOption({ label: 'Piano' });
  check('tuner: piano shows 88 keys', (await page.locator('.pkey').count()) === 88 && (await stringCount()) === 0);
  await page.getByLabel('Instrument').selectOption({ label: 'Quena' });
  check('tuner: quena chart has 15 notes', (await page.locator('.quena-note').count()) === 15);
  check('tuner: quena key finder is offered', await page.getByRole('button', { name: "Find my quena's key" }).isVisible());
  await page.getByLabel('Instrument').selectOption({ label: 'Any instrument' });
  check('tuner: note finder shows recent notes and pitch', await page.getByLabel('A4 pitch').isVisible() && await page.getByText('Last notes').isVisible());
  await page.getByLabel('Instrument').selectOption('guitar');
  check('tuner: back to guitar strings', (await stringCount()) === 6);
  await page.getByRole('radio', { name: 'Voice' }).click();
  check('voice: range finder is offered', (await page.locator('main').innerText()).includes('range'));
  await page.getByRole('radio', { name: 'Sing check' }).click();
  check('voice: sing check without a song', (await page.locator('main').innerText()).includes('Tap a chord'));
  await page.getByRole('radio', { name: 'Tuner', exact: true }).click();

  // Send button: run the app's own button code on a song page from another site
  await page.locator('.tabs button', { hasText: 'Add' }).click();
  const href = await page.locator('a.bookmarklet').getAttribute('href');
  check('send button has a javascript: link', href?.startsWith('javascript:'), href?.slice(0, 40));
  const site = await ctx.newPage();
  await site.route('https://songs.example/**', (r) => r.fulfill({
    contentType: 'text/html',
    body: `<html><head><title>Riverside Chords by Test Band | Song Site</title></head><body>
      <nav>Home Charts Login</nav>
      <pre>[Verse]\nC        G\nDown by the riverside\nAm       F\nWater running wide\n\n[Chorus]\nF    C\nSing it now</pre>
      </body></html>`,
  }));
  await site.goto('https://songs.example/riverside');
  const [opened] = await Promise.all([ctx.waitForEvent('page'), site.evaluate(decodeURIComponent(href.slice('javascript:'.length)))]);
  await opened.waitForSelector('.preview');
  const preview = await opened.locator('.preview').innerText();
  check('song opens in the app from the button', preview.includes('C G Am F'), preview);
  check('title and artist come from the page', (await opened.getByLabel('Title').inputValue()) === 'Riverside' && (await opened.getByLabel('Artist').inputValue()) === 'Test Band');
  check('address is cleaned after handoff', !opened.url().includes('#send'), opened.url());
  await opened.getByRole('button', { name: 'Save for offline' }).click();
  await opened.waitForSelector('.chart .chord');
  check('sent song is saved and playable', (await opened.locator('.song-head h2').innerText()) === 'Riverside');
  await opened.close();
  await site.close();

  // Android share sheet
  await page.goto(URL + '?title=Shared&text=' + encodeURIComponent('G    D\nShared words'));
  const shared = await page.locator('.preview').innerText().catch(() => '');
  check('share sheet text opens in the importer', shared.includes('G D'), shared);
  await page.goto(URL);

  // Collect mode: songs sent with the collect button wait in a queue
  const wire = (u, t, c) => URL + '#collect=' + encodeURIComponent(JSON.stringify({ v: 1, u, t, c: [c] }));
  const send = async (u, t, c) => { await page.goto('about:blank'); await page.goto(wire(u, t, c)); await page.getByText(/in your queue/).first().waitFor({ timeout: 5000 }).catch(() => undefined); };
  await send('https://songs.example/one', 'Queue One', 'C    G\nFirst queued words');
  await send('https://songs.example/one', 'Queue One', 'C    G\nFirst queued words');
  await send('https://songs.example/two', 'Queue Two', 'Am   F\nSecond queued words');
  check('collect: address is cleaned', !page.url().includes('#collect'), page.url());
  await page.locator('.tabs button', { hasText: 'Add' }).click();
  const saveAll = page.getByRole('button', { name: /Save all/ });
  check('collect: queue holds two songs, the repeat added once', (await saveAll.innerText()).includes('(2)'), await saveAll.innerText());
  await page.reload();
  await page.locator('.tabs button', { hasText: 'Add' }).click();
  check('collect: queue survives a reload', (await saveAll.innerText()).includes('(2)'));
  await saveAll.click();
  await page.getByText('Queue Two').first().waitFor({ timeout: 5000 }).catch(() => undefined);
  const libText = await page.locator('main').innerText();
  check('collect: save all adds them to the library', libText.includes('Queue One') && libText.includes('Queue Two'), libText.slice(0, 200));
  await page.locator('.tabs button', { hasText: 'Add' }).click();
  check('collect: queue is empty after saving', (await page.getByRole('button', { name: /Save all/ }).count()) === 0);
  check('collect: collect button link exists', (await page.locator('a.collect-link').count()) === 1);
  await page.getByRole('button', { name: 'Scan a whole songbook' }).click();
  check('songbook scan starts with page 1', await page.getByText('Take page 1').isVisible());
  await page.goto(URL);

  // Strumming: pattern strip, choice remembered, section override, landscape slim row
  await page.locator('.song-item', { hasText: 'Porch Light' }).click();
  check('strum strip shows a pattern with counts', (await page.locator('[data-testid="strum-strip"]').innerText()).includes('&'));
  check('a new song starts with all downs', (await page.getByLabel('Strumming pattern', { exact: true }).locator('option:checked').innerText()) === 'All downs');
  await page.getByLabel('Strumming pattern', { exact: true }).selectOption('folk');
  await page.waitForTimeout(400);
  await page.reload();
  await page.locator('.song-item', { hasText: 'Porch Light' }).click();
  check('strum pattern is remembered', (await page.getByLabel('Strumming pattern', { exact: true }).inputValue()) === 'folk');
  await page.getByRole('button', { name: /Practice/ }).click();
  const lit = page.locator('[data-testid="strum-strip"] .now');
  const litIndex = () => lit.evaluate((el) => [...el.parentElement.children].indexOf(el)).catch(() => -1);
  const firstLit = await lit.waitFor({ timeout: 3000 }).then(litIndex, () => -1);
  await page.waitForTimeout(500);
  const laterLit = await litIndex();
  check('practice lights up the beat and moves on', firstLit >= 0 && laterLit >= 0 && laterLit !== firstLit, `${firstLit} → ${laterLit}`);
  await page.getByRole('button', { name: /Practice|Stop/ }).first().click();
  await page.setViewportSize({ width: 844, height: 390 });
  await page.getByRole('button', { name: 'Scroll', exact: true }).click().catch(() => {});
  await page.waitForTimeout(300);
  const stripLand = await page.locator('[data-testid="strum-strip"]').innerText().catch(() => '');
  check('landscape: only a slim row of arrows', !stripLand.includes('Folk') && !stripLand.includes('Practice'), stripLand);
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.fullscreenElement && document.exitFullscreen());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();

  // Photo import: read a two-song songbook page (Do Re Mi chords, numbered titles)
  const photo = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1500; c.height = 1000;
    const g = c.getContext('2d'); g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, 1500, 1000); g.fillStyle = '#111';
    g.font = 'bold 44px sans-serif'; g.fillText('1. Luz Del Alba', 80, 110);
    g.font = '32px monospace';
    g.fillText('Sol         Do          Sol', 80, 200);
    g.fillText('Despierta mi alma al cantar hoy', 80, 240);
    g.fillText('Re7             Sol', 80, 320);
    g.fillText('Tu gracia me guarda siempre', 80, 360);
    g.font = 'bold 44px sans-serif'; g.fillText('2. Rio De Paz', 80, 520);
    g.font = '32px monospace';
    g.fillText('Lam       Mi7      Lam', 80, 610);
    g.fillText('Corre el rio hacia el mar azul', 80, 650);
    return c.toDataURL('image/png').split(',')[1];
  });
  const readPhoto = async () => {
    await page.locator('.tabs button', { hasText: 'Add' }).click();
    await page.locator('input[aria-label="Choose photos"]').setInputFiles({ name: 'page.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') });
    await page.waitForSelector('.photo-results, .photo .error', { timeout: 120000 });
    return page.locator('.photo-card input[aria-label^="Title"]').evaluateAll((e) => e.map((x) => x.value));
  };
  const titles = await readPhoto();
  check('photo: two songs found and split by title', titles.join('|') === 'Luz Del Alba|Rio De Paz', titles.join('|'));
  const chart1 = await page.getByLabel('Chart of song 1').inputValue();
  check('photo: chords sit over the right words', /^Sol\s+Do\s+Sol/m.test(chart1) && chart1.includes('Despierta mi alma'), chart1);
  await page.getByRole('button', { name: 'Save 2 songs' }).click();
  check('photo: both songs saved', (await page.locator('.song-item', { hasText: 'Luz Del Alba' }).count()) === 1 && (await page.locator('.song-item', { hasText: 'Rio De Paz' }).count()) === 1);

  // Do Re Mi chord names
  await page.locator('.song-item', { hasText: 'Luz Del Alba' }).click();
  const chartText = () => page.locator('.chart').innerText();
  check('Do Re Mi song shows Do Re Mi chords', /\bSol\b/.test(await chartText()) && (await page.getByRole('radio', { name: 'Do Re Mi' }).getAttribute('aria-checked')) === 'true');
  await page.getByRole('radio', { name: 'C D E' }).click();
  check('switch to C D E', /\bG\b/.test(await chartText()) && /\bD7\b/.test(await chartText()), await chartText());
  await page.getByRole('radio', { name: 'Do Re Mi' }).click();

  // Wait until a value is really stored before reloading (saves are asynchronous).
  const stored = (fn) => page.waitForFunction(fn, null, { timeout: 5000 }).catch(() => {});
  const readDb = `new Promise((res) => { const r = indexedDB.open('chord-caddie'); r.onsuccess = () => { const db = r.result; const out = {}; const t = db.transaction(['settings', 'songs']); t.objectStore('settings').get('settings').onsuccess = (e) => { out.settings = e.target.result; }; t.objectStore('songs').getAll().onsuccess = (e) => { out.songs = e.target.result; }; t.oncomplete = () => { db.close(); res(out); }; }; })`;
  // Organizing: search, info (songbook, labels), grouping
  const songsTab = () => page.locator('.tabs button', { hasText: 'Songs' }).click();
  await songsTab();
  const search = page.getByLabel('Search songs', { exact: true });
  await search.fill('luz del alba');
  check('search finds a song without accents or capitals', (await page.locator('.song-item', { hasText: 'Luz Del Alba' }).count()) === 1 && (await page.locator('.song-item', { hasText: 'Porch Light' }).count()) === 0);
  await search.fill('Lam');
  check('search by chord (Do Re Mi) finds the song', (await page.locator('.song-item', { hasText: 'Rio De Paz' }).count()) === 1);
  await search.fill('');
  await page.getByRole('button', { name: 'Info for Porch Light' }).click();
  await page.getByLabel('Songbook').fill('Himnario');
  await page.getByLabel('Number').fill('13');
  await page.getByPlaceholder('Add a label').fill('Domingo');
  await page.getByPlaceholder('Add a label').press('Enter');

  // Find details online (the music sites are simulated here)
  await page.route('https://itunes.apple.com/**', (r) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ resultCount: 1, results: [
    { trackName: 'Porch Light', artistName: 'The Chord Caddie', collectionName: 'Practice Songs', primaryGenreName: 'Folk', releaseDate: '2020-05-01T07:00:00Z', artworkUrl100: 'https://is1.example/a/100x100bb.jpg', previewUrl: 'https://audio.example/p.m4a', trackViewUrl: 'https://music.example/t' },
  ] }) }));
  await page.route('https://musicbrainz.org/**', (r) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ recordings: [] }) }));
  await page.getByRole('button', { name: 'Find details online' }).click();
  await page.getByRole('button', { name: 'Use this' }).first().click();
  check('details found online fill the empty fields', (await page.getByLabel('Album').inputValue()) === 'Practice Songs' && (await page.getByLabel('Genre').inputValue()) === 'Folk');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await search.fill('#13');
  check('search by songbook number', (await page.locator('.song-item', { hasText: 'Porch Light' }).count()) === 1);
  await search.fill('');
  await page.getByLabel('Group songs by').selectOption('label');
  check('group by label', (await page.locator('.library-group').allTextContents()).includes('Domingo'));
  await stored(`${readDb}.then((d) => (window.__d = d)) && window.__d?.settings?.groupBy === 'label'`);
  await page.reload();
  check('grouping is remembered', (await page.getByLabel('Group songs by').inputValue()) === 'label');
  await page.getByLabel('Group songs by').selectOption('az');

  // Duplicates: the same page read again is caught before saving
  await readPhoto();
  await page.getByRole('button', { name: 'Save 2 songs' }).click();
  const dupe = page.getByRole('dialog', { name: 'This looks like a song you already have' });
  check('duplicate warning shows how alike', (await dupe.innerText()).includes('% alike'));
  await page.getByRole('button', { name: "Don't add" }).click();
  await page.getByRole('button', { name: "Don't add" }).click();
  await songsTab();
  check("don't add keeps one copy", (await page.locator('.song-item', { hasText: 'Luz Del Alba' }).count()) === 1);
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Check for duplicates' }).click();
  check('duplicates list opens', await page.getByRole('heading', { name: 'Duplicate songs' }).isVisible());
  await page.getByRole('button', { name: /Back/ }).click();

  // Setlists: build one, play it in order
  await page.getByRole('radio', { name: 'Setlists' }).click();
  await page.getByRole('button', { name: 'New setlist' }).click();
  await page.getByLabel('Setlist name').fill('Domingo');
  await page.getByRole('button', { name: 'Add songs' }).click();
  await page.locator('.sl-pick-list label', { hasText: 'Porch Light' }).click();
  await page.locator('.sl-pick-list label', { hasText: 'Luz Del Alba' }).click();
  await page.getByRole('button', { name: 'Add 2 songs' }).click();
  check('setlist lists its songs in order', (await page.getByRole('list', { name: 'Songs in this setlist' }).innerText()).indexOf('Porch Light') < (await page.getByRole('list', { name: 'Songs in this setlist' }).innerText()).indexOf('Luz Del Alba'));
  await page.getByRole('button', { name: '▶ Play from the start' }).click();
  check('setlist plays song 1 of 2', (await page.locator('.where').innerText()).includes('1 of 2') && (await page.locator('.song-head h2').innerText()).includes('Porch Light'));
  await page.getByRole('button', { name: 'Next song ▶' }).click();
  check('next song in the setlist', (await page.locator('.where').innerText()).includes('2 of 2') && (await page.locator('.song-head h2').innerText()).includes('Luz Del Alba'));
  await page.getByRole('button', { name: 'End setlist' }).click();
  await page.reload();
  await page.getByRole('radio', { name: 'Setlists' }).click();
  check('setlist is saved', (await page.locator('.song-item', { hasText: 'Domingo' }).count()) === 1);
  await page.getByRole('radio', { name: 'Songs' }).click();

  // Song catalog (public-domain hymns) and favorites
  await page.locator('.tabs button', { hasText: 'Songs' }).click();
  await page.getByRole('radio', { name: 'Catalog' }).click();
  const catSearch = page.getByLabel('Search the catalog');
  await catSearch.waitFor();
  check('catalog opens in Español for a Do Re Mi player', (await page.getByRole('group', { name: 'Language' }).locator('.on, [aria-pressed="true"]').first().innerText()).includes('Español'));
  await page.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'All' }).click();
  await catSearch.fill('amazing grace');
  await page.locator('.song-item', { hasText: 'Amazing Grace' }).first().click();
  check('catalog preview shows chords over the words', (await page.getByTestId('catalog-chart').innerText()).includes('Amazing grace'));
  await page.getByRole('button', { name: 'Add to my songs' }).click();
  await page.waitForTimeout(500);
  await page.locator('.tabs button', { hasText: 'Songs' }).click();
  await page.getByRole('radio', { name: 'Songs' }).click();
  check('catalog song added to my songs', (await page.locator('.song-item', { hasText: 'Amazing Grace' }).count()) >= 1);
  await page.getByRole('radio', { name: 'Catalog' }).click();
  await page.getByLabel('Search the catalog').fill('castillo fuerte');
  check('Spanish hymns are in the catalog (accents ignored)', (await page.locator('main').innerText()).toLowerCase().includes('castillo fuerte'));
  await page.getByRole('radio', { name: 'Songs' }).click();
  await page.locator('li', { has: page.locator('.song-item', { hasText: 'Rio De Paz' }) }).getByRole('button', { name: 'Add to favorites' }).click();
  await stored(`${readDb}.then((d) => (window.__d = d)) && window.__d?.songs?.some((x) => x.title === 'Rio De Paz' && x.favorite)`);
  await page.reload();
  await page.getByRole('group', { name: 'Filter by label' }).getByRole('button', { name: /Favorites/ }).click();
  const favs = await page.locator('.song-item .t').allTextContents();
  check('favorites are remembered and filtered', favs.length === 1 && favs[0].includes('Rio De Paz'), favs.join('|'));
  await page.getByRole('group', { name: 'Filter by label' }).getByRole('button', { name: /Favorites/ }).click();

  // Offline launch
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await ctx.setOffline(true);
  await page.reload();
  const offlineOk = await page.getByText('Porch Light').first().isVisible({ timeout: 5000 }).catch(() => false);
  check('launches offline with saved songs', offlineOk);
  const offTitles = await readPhoto();
  check('photo reader works offline after the first use', offTitles.length === 2, offTitles.join('|'));
  await ctx.setOffline(false);

  check('no page errors', errors.length === 0, errors.join('; '));
} finally {
  await browser.close();
  process.kill(-server.pid);
}
console.log(failures ? `\n${failures} check(s) failed` : '\nAll end-to-end checks passed');
process.exit(failures ? 1 : 0);

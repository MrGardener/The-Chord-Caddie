import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { detectPitch, readTuning, midiToFreq, midiName } from './tuner/pitch';
import { TUNINGS } from './tuner/tunings';
import { db } from './db';
import { newSong, viewSong } from './song';
import { parseChart } from './parse/chart';
import { nudge } from './nudge';
import { profile, rank } from './match';
import { CATALOG } from './catalog';
import { guitarVoicing } from '../instruments/guitar';

const sine = (freq: number, sr = 44100, n = 4096, harmonics = false) =>
  Float32Array.from({ length: n }, (_, i) => {
    const t = (2 * Math.PI * freq * i) / sr;
    return 0.5 * Math.sin(t) + (harmonics ? 0.3 * Math.sin(2 * t) + 0.2 * Math.sin(3 * t) : 0);
  });

describe('tuner', () => {
  it.each([82.41, 110, 146.83, 196, 246.94, 329.63, 73.42])('detects %f Hz within 1%', (f) => {
    const got = detectPitch(sine(f, 44100, 4096, true), 44100)!;
    expect(Math.abs(got - f) / f).toBeLessThan(0.01);
  });

  it('ignores silence', () => {
    expect(detectPitch(new Float32Array(4096), 44100)).toBeNull();
  });

  it('matches strings and reports cents', () => {
    const std = TUNINGS[0].notes;
    const r = readTuning(midiToFreq(45) * Math.pow(2, 10 / 1200), std, null);
    expect(r).toMatchObject({ note: 'A2', string: 1, cents: 10 });
  });

  it('locks to a chosen string', () => {
    const r = readTuning(midiToFreq(40), TUNINGS[0].notes, 1);
    expect(r.string).toBe(1);
    expect(r.cents).toBe(-500);
  });

  it('has the guitar, ukulele and charango tunings', () => {
    const ids = (i: string) => TUNINGS.filter((t) => t.instrument === i).map((t) => t.id);
    expect(ids('guitar')).toEqual(['standard', 'drop-d', 'half-down', 'open-g', 'open-d', 'dadgad']);
    expect(ids('ukulele')).toEqual(['uke-standard', 'uke-low-g', 'uke-baritone', 'uke-d']);
    expect(ids('charango')).toEqual(['charango']);
    const notes = (id: string) => TUNINGS.find((t) => t.id === id)!.notes.map(midiName);
    expect(notes('uke-standard')).toEqual(['G4', 'C4', 'E4', 'A4']);
    expect(notes('charango')).toEqual(['G4', 'C5', 'E5', 'E4', 'A4', 'E5']);
  });

  it('detects the high strings of ukulele and charango', () => {
    for (const f of [392, 523.25, 659.26]) {
      const got = detectPitch(sine(f, 44100, 4096, true), 44100)!;
      expect(Math.abs(got - f) / f).toBeLessThan(0.01);
    }
  });
});

const CHART = '[Verse]\nG       D\nHello my friend\nEm      C\nHow are you\n[Chorus]\nC  G\nla la';

describe('offline persistence', () => {
  it('saves and restores a song with nudged chords and prefs', async () => {
    const song = newSong({ title: 'Hello', lines: parseChart(CHART).lines });
    song.lines[1] = nudge(song.lines[1], 1, 1, 'char');
    song.prefs = { ...song.prefs, arrangement: 'simple', startChord: 'A', startMode: 'fit' };
    await db.putSong(song);
    const back = await db.getSong(song.id);
    expect(back).toEqual(song);
    expect(back!.lines[1].chords[1].col).toBe(9);
    expect((await db.allSongs()).length).toBe(1);
    await db.setSetting('alignMode', 'beat');
    expect(await db.getSetting('alignMode')).toBe('beat');
    await db.deleteSong(song.id);
    expect(await db.allSongs()).toEqual([]);
  });
});

describe('song view pipeline', () => {
  const base = newSong({ lines: parseChart(CHART).lines });

  it('transposes and respects flat keys', () => {
    const v = viewSong({ ...base, prefs: { ...base.prefs, transpose: 3 } });
    expect(v.names[1]).toEqual(['Bb', 'F']);
    expect(v.used).toEqual(['Bb', 'F', 'Gm', 'Eb']);
  });

  it('applies the starting chord on top of the arrangement', () => {
    const v = viewSong({ ...base, prefs: { arrangement: 'complete', transpose: 0, startChord: 'C', startMode: 'shift' } });
    expect(v.names[1]).toEqual(['Cmaj7', 'G7']);
  });

  it('nudging never changes chord names', () => {
    const moved = { ...base, lines: base.lines.map((l, i) => (i === 1 ? nudge(l, 0, 1, 'beat') : l)) };
    expect(viewSong(moved).names).toEqual(viewSong(base).names);
  });
});

describe('matching', () => {
  it('ranks songs that use the same chords first', () => {
    const current = profile(['G', 'D', 'Em', 'C']);
    const ranked = rank(current, CATALOG.map((c) => ({ item: c.title, profile: profile(c.chords) })));
    expect(ranked[0].reasons[0]).toBe('Uses only chords from this song');
    expect(ranked.slice(0, 4).map((r) => r.item)).toContain("I'm Yours");
    expect(ranked.map((r) => r.item)).not.toContain('Hey Jude');
  });
});

describe('guitar voicings', () => {
  it('uses open shapes and barre fallbacks for every common chord', () => {
    expect(guitarVoicing('G')!.frets).toEqual([3, 2, 0, 0, 0, 3]);
    expect(guitarVoicing('Bb')).toEqual({ frets: [null, 1, 3, 3, 3, 1], barre: 1 });
    expect(guitarVoicing('F#m')).toEqual({ frets: [2, 4, 4, 2, 2, 2], barre: 2 });
    expect(guitarVoicing('Cadd9')!.frets).toEqual([null, 3, 2, 0, 1, 0]);
    for (const r of ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'])
      for (const s of ['', 'm', '7', 'm7', 'maj7', 'sus4', 'dim', 'm7b5'])
        expect(guitarVoicing(r + s), r + s).not.toBeNull();
  });
});

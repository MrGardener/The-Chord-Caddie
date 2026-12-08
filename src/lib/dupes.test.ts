import { describe, expect, it } from 'vitest';
import { duplicatePairs, findDuplicates, normalizeTitle, similarity } from './dupes';
import { newSong, Song } from './song';
import { parseChart } from './parse/chart';

const mk = (title: string, chart: string): Song => newSong({ title, artist: '', lines: parseChart(chart).lines });

const V1 = `Sol        Do
Cuando miro el cielo estrellado
Re         Sol
Veo la obra de tus manos grandes
Sol        Do
La luna y las estrellas que formaste
Re         Sol
Y me pregunto quien soy yo`;
const V2 = `Sol        Do
Tu cuidas cada flor del campo
Re         Sol
Y alimentas las aves del cielo
Sol        Do
Con cuanto mas amor me cuidaras
Re         Sol
A mi que soy tu hijo amado`;
const V3 = `Sol        Do
Cuando llegue la noche oscura
Re         Sol
No temere porque tu estas aqui
Sol        Do
Tu luz brilla en mi camino
Re         Sol
Y me guias hasta el amanecer`;
const V4 = `Sol        Do
Al fin veremos tu rostro hermoso
Re         Sol
Y cantaremos con todos los santos
Sol        Do
Por siempre y para siempre
Re         Sol
Gloria a ti mi Dios y Rey`;

describe('duplicate detection', () => {
  const full = mk('Cuando Miro El Cielo', [V1, V2, V3, V4].join('\n\n'));

  it('ignores accents, case and punctuation', () => {
    const other = mk('CUANDO MIRO EL CIELO!', [V1, V2, V3, V4].join('\n\n')
      .replace('cielo estrellado', 'cielo estrellado,').replace('quien', 'quién').replace('Tu cuidas', '¡Tú cuidas'));
    expect(similarity(full, other)).toBeGreaterThanOrEqual(0.9);
  });

  it('still matches when the chords are in another key', () => {
    const moved = mk('Cuando Miro El Cielo', [V1, V2, V3, V4].join('\n\n').replace(/Sol/g, 'La').replace(/Do/g, 'Re').replace(/Re(?=\s{5,})/g, 'Mi'));
    expect(similarity(full, moved)).toBeGreaterThanOrEqual(0.95);
  });

  it('still matches when a verse is missing', () => {
    const short = mk('Cuando Miro El Cielo', [V1, V2, V4].join('\n\n'));
    expect(similarity(full, short)).toBeGreaterThanOrEqual(0.8);
    expect(findDuplicates(short, [full])[0].song).toBe(full);
  });

  it('ignores section headers and repeat marks', () => {
    const marked = mk('Cuando Miro El Cielo', `(Coro)\n${V1}\n\n${V2} //\n\nPuente\n${V3}\n\n${V4}`);
    expect(similarity(full, marked)).toBeGreaterThanOrEqual(0.9);
  });

  it('keeps two different hymns that share a chorus line apart', () => {
    const chorus = `Sol        Do
Santo santo santo es el Senor
Re         Sol
Digno es el Cordero de Dios`;
    const a = mk('Himno A', `${V1}\n\n${chorus}`);
    const b = mk('Himno B', `${V3}\n\n${chorus}`);
    expect(similarity(a, b)).toBeLessThan(0.8);
  });

  it('keeps Spanish hymns with similar titles but different lyrics apart', () => {
    const a = mk('13. Cuán Grande Es Él', [V1, V2].join('\n\n'));
    const b = mk('14. Cuán Grande Es Su Amor', [V3, V4].join('\n\n'));
    expect(similarity(a, b)).toBeLessThan(0.8);
    const same = mk('Cuán grande es él', [V3, V4].join('\n\n'));
    expect(similarity(a, same)).toBeLessThan(0.8);
  });

  it('compares chord-only charts by title and progression', () => {
    const a = mk('Blues en Mi', 'Mi Mi La Mi\nSi La Mi Si');
    const b = mk('Blues en Mi', 'Mi Mi La Mi\nSi La Mi Si');
    const c = mk('Otra cosa', 'Do Fa Sol Do\nDo Fa Sol Do');
    expect(similarity(a, b)).toBeGreaterThanOrEqual(0.8);
    expect(similarity(a, c)).toBeLessThan(0.5);
  });

  it('strips songbook numbers from titles', () => {
    expect(normalizeTitle('13. Cristo Es La Peña')).toBe('cristo es la pena');
  });

  it('finds pairs in a library of 500 songs quickly', () => {
    const words = Array.from({ length: 400 }, (_, i) => `palabra${i}`);
    const rnd = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const r = rnd(7);
    const songs: Song[] = [];
    for (let i = 0; i < 500; i++) {
      const lines = Array.from({ length: 16 }, () => Array.from({ length: 6 }, () => words[Math.floor(r() * words.length)]).join(' '));
      songs.push(mk(`Song ${i}`, lines.join('\n')));
    }
    songs.push(mk('copy', songs[3].lines.map((l) => l.text).join('\n')));
    const t = Date.now();
    const pairs = duplicatePairs(songs);
    expect(Date.now() - t).toBeLessThan(3000);
    expect(pairs.length).toBe(1);
    expect(pairs[0].b.title).toBe('copy');
  });
});

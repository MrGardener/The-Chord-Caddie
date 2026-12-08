// Small made-up catalog files for tests.
const base = { rights: 'public-domain', rightsNote: 'Words 1779; public domain', source: { name: 'Example', url: 'https://example.org/x' } };
export const FIXTURE_EN = {
  version: 1,
  songs: [
    { ...base, id: 'en-green-hills', title: 'Green Hills', lang: 'en', kind: 'hymn', authors: { words: 'A. Writer', music: 'B. Composer' }, year: 1850, chordsBy: 'The Chord Caddie', tags: ['Easter'],
      text: 'Verse 1\nG       C      G\nGreen hills are calling me\nD        G\nHome across the sea\n' },
    { ...base, id: 'en-small-light', title: 'Small Light', lang: 'en', kind: 'chorus', authors: { words: 'C. Author' }, chordsBy: 'source',
      text: 'Chorus\nC       F    C\nA small light shines tonight\n' },
  ],
};
export const FIXTURE_ES = {
  version: 1,
  songs: [
    { ...base, id: 'es-cancion-paz', title: 'Canción de Paz', lang: 'es', kind: 'song', authors: { words: 'Ana Pérez', translator: 'J. Cabrera' }, year: 1880, chordsBy: 'The Chord Caddie', tags: ['Navidad'],
      text: 'Estrofa 1\nG       D     G\nPaz en la tierra hoy\nC        G\nLuz para el camino\n' },
  ],
};


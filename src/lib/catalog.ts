// Well-known beginner songs with the chords most charts use, for "Find more songs".
export interface CatalogSong { title: string; artist: string; chords: string[] }

const S = (title: string, artist: string, chords: string) => ({ title, artist, chords: chords.split(' ') });

export const CATALOG: CatalogSong[] = [
  S("Knockin' on Heaven's Door", 'Bob Dylan', 'G D Am G D C'),
  S('Horse with No Name', 'America', 'Em D Em D'),
  S('Stand by Me', 'Ben E. King', 'A F#m D E A'),
  S('Let It Be', 'The Beatles', 'C G Am F C G F C'),
  S('Brown Eyed Girl', 'Van Morrison', 'G C G D G C G D'),
  S('Wonderwall', 'Oasis', 'Em7 G Dsus4 A7sus4 C D'),
  S('Sweet Home Alabama', 'Lynyrd Skynyrd', 'D C G'),
  S('Riptide', 'Vance Joy', 'Am G C'),
  S('Leaving on a Jet Plane', 'John Denver', 'G C G C G C D'),
  S('Bad Moon Rising', 'Creedence Clearwater Revival', 'D A G D'),
  S('Three Little Birds', 'Bob Marley', 'A D A E D A'),
  S('Twist and Shout', 'The Beatles', 'D G A'),
  S('Hey Jude', 'The Beatles', 'F C C7 F Bb F C F'),
  S('Zombie', 'The Cranberries', 'Em C G D'),
  S('Someone Like You', 'Adele', 'A E F#m D'),
  S("I'm Yours", 'Jason Mraz', 'G D Em C'),
  S('Take Me Home, Country Roads', 'John Denver', 'G Em D C G'),
  S("Blowin' in the Wind", 'Bob Dylan', 'G C D G C G'),
  S('Imagine', 'John Lennon', 'C Cmaj7 F C Cmaj7 F'),
  S('Love Me Do', 'The Beatles', 'G C G C D'),
  S('Wish You Were Here', 'Pink Floyd', 'C D Am G D C Am G'),
  S('Wagon Wheel', 'Old Crow Medicine Show', 'G D Em C G D C'),
  S('Ring of Fire', 'Johnny Cash', 'G C G D G'),
  S('House of the Rising Sun', 'The Animals', 'Am C D F Am C E Am'),
  S('Hallelujah', 'Leonard Cohen', 'C Am C Am F G C G'),
  S('Good Riddance (Time of Your Life)', 'Green Day', 'G C D Em D C G'),
  S('Jolene', 'Dolly Parton', 'Am C G Am G Em Am'),
  S('Perfect', 'Ed Sheeran', 'G Em C D'),
];

export const searchUrl = (s: CatalogSong) =>
  `https://duckduckgo.com/?q=${encodeURIComponent(`${s.title} ${s.artist} chords`)}`;

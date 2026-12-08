import { useState } from 'react';
import type { Song } from '../lib/song';
import { addTag, allBooks, allGenres, allLabels } from '../lib/library';
import { Candidate, ExtraFields, fillExtras, fillFields } from '../lib/lookup';
import { FindOnline } from './FindOnline';
import './info.css';

interface Props {
  song: Song;
  /** The whole library, for suggestions (genres, labels, songbooks already used). */
  library: Song[];
  onChange: (s: Song) => void;
  onClose: () => void;
}

const toNumber = (s: string): number | undefined => {
  const n = parseInt(s, 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export function SongInfo({ song, library, onChange, onClose }: Props) {
  const [title, setTitle] = useState(song.title);
  const [artist, setArtist] = useState(song.artist);
  const [book, setBook] = useState(song.book ?? '');
  const [number, setNumber] = useState(song.number?.toString() ?? '');
  const [genre, setGenre] = useState(song.genre ?? '');
  const [album, setAlbum] = useState(song.album ?? '');
  const [year, setYear] = useState(song.year?.toString() ?? '');
  const [tags, setTags] = useState<string[]>(song.tags ?? []);
  const [draft, setDraft] = useState('');
  const [extras, setExtras] = useState<ExtraFields>({ artworkUrl: song.artworkUrl, previewUrl: song.previewUrl, links: song.links });

  const takeDraft = (): string[] => {
    const next = draft
      .split(',')
      .reduce((all, part) => addTag(all, part), tags);
    setTags(next);
    setDraft('');
    return next;
  };

  function save() {
    const finalTags = takeDraft();
    const y = toNumber(year);
    const next: Song = {
      ...song,
      title: title.trim() || song.title,
      artist: artist.trim(),
      book: book.trim() || undefined,
      number: toNumber(number),
      genre: genre.trim() || undefined,
      album: album.trim() || undefined,
      year: y,
      artworkUrl: extras.artworkUrl,
      previewUrl: extras.previewUrl,
      links: extras.links,
      tags: finalTags.length ? finalTags : undefined,
      updatedAt: Date.now(),
    };
    onChange(next);
    onClose();
  }

  function applyCandidate(c: Candidate, replace: boolean) {
    const f = fillFields({ artist, album, year, genre }, c, replace);
    setArtist(f.artist);
    setAlbum(f.album);
    setYear(f.year);
    setGenre(f.genre);
    setExtras(fillExtras(extras, c, replace));
  }

  const suggestions = allLabels(library).filter((l) => !tags.some((t) => t.toLowerCase() === l.toLowerCase()));

  return (
    <section className="info" aria-label="Song info">
      <h2>About this song</h2>

      <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Artist<input value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="Who sings or wrote it" /></label>

      <div className="info-row">
        <label className="grow">Songbook<input list="info-books" value={book} onChange={(e) => setBook(e.target.value)} placeholder="For example Himnario" /></label>
        <label className="num">Number<input inputMode="numeric" value={number} onChange={(e) => setNumber(e.target.value.replace(/\D/g, ''))} placeholder="13" /></label>
      </div>

      <label>Genre<input list="info-genres" value={genre} onChange={(e) => setGenre(e.target.value)} placeholder="For example Worship" /></label>

      <div className="info-labels">
        <label htmlFor="info-label-input">Labels</label>
        <p className="hint">Your own words to sort songs, like Sunday or Easy. Press Enter or comma to add one.</p>
        {tags.length > 0 && (
          <ul className="chips">
            {tags.map((t) => (
              <li key={t} className="chip">
                {t}
                <button type="button" aria-label={`Remove label ${t}`} onClick={() => setTags(tags.filter((x) => x !== t))}>×</button>
              </li>
            ))}
          </ul>
        )}
        <input
          id="info-label-input"
          list="info-label-list"
          value={draft}
          placeholder="Add a label"
          onChange={(e) => {
            const v = e.target.value;
            if (v.includes(',')) { setTags(v.split(',').reduce((all, part) => addTag(all, part), tags)); setDraft(''); }
            else setDraft(v);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); takeDraft(); }
            else if (e.key === 'Backspace' && !draft && tags.length) setTags(tags.slice(0, -1));
          }}
          onBlur={() => draft.trim() && takeDraft()}
        />
        {suggestions.length > 0 && (
          <div className="chips suggest" aria-label="Labels you already use">
            {suggestions.slice(0, 12).map((l) => (
              <button key={l} type="button" className="chip add" onClick={() => setTags(addTag(tags, l))}>+ {l}</button>
            ))}
          </div>
        )}
      </div>

      <div className="info-row">
        <label className="grow">Album<input value={album} onChange={(e) => setAlbum(e.target.value)} /></label>
        <label className="num">Year<input inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="1998" /></label>
      </div>

      <section className="info-online" data-slot="find-online" aria-label="Find details online">
        <FindOnline title={title} artist={artist} onUse={applyCandidate} />
      </section>

      <datalist id="info-books">{allBooks(library).map((b) => <option key={b} value={b} />)}</datalist>
      <datalist id="info-genres">{allGenres(library).map((g) => <option key={g} value={g} />)}</datalist>
      <datalist id="info-label-list">{suggestions.map((l) => <option key={l} value={l} />)}</datalist>

      <div className="info-actions">
        <button onClick={onClose}>Cancel</button>
        <button className="primary" onClick={save}>Save</button>
      </div>
    </section>
  );
}

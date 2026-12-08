# Catalog review

Songs found while building the song catalog that are **not shipped**. Nothing in this folder is served: it sits outside `public/`, so the app never loads it.

## Files

| File | What it holds |
|---|---|
| `en-doubtful.json` (44 songs) | English songs fully prepared (title, authors, rights note, source, chords, lyrics) but with rights not yet settled. |
| `es-doubtful.json` (40 songs) | Spanish songs, prepared in the same way. |
| `en-copyrighted.md` | English songs clearly under copyright, listed by title, authors and rights holder only. No lyrics or chords. |
| `es-copyrighted.md` | Spanish songs clearly under copyright, listed the same way. |

Each doubtful entry has:

- `doubt`: what is unsettled.
- `owners`: who holds the rights, and the references checked.
- `settle`: what would settle it. The Spanish file has no `settle` field; its `doubt` text says what would settle it.

## The public-domain test

A song is shipped as public domain when either:

- it was published before 1930 in the US, or
- all its authors and translators are long dead.

Open licences (CC0, and CC-BY with the credit shown in the app) are shippable too.

A song that fails both tests is copyrighted. A song where the facts are not known is doubtful.

## Doubtful is not shipped

Doubtful songs stay out of `public/catalog/` until the owner decides what to do with them. The copyrighted lists are references only; a title there would need new sources and a new rights check before it could be prepared.

Modern copyrighted songs are not in the app. Players add their own copy for personal use (Send button, photo or paste), and it stays on their device.

## Promoting a song once its rights are settled

1. Move the entry from `en-doubtful.json` or `es-doubtful.json` into the `songs` array of `public/catalog/en.json` or `es.json`.
2. Set `rights` to `public-domain`, `CC0-1.0` or `CC-BY-3.0`, and update `rightsNote` with what settled it.
3. Remove the `doubt`, `owners` and `settle` fields (if present).
4. Run `npm run verify`.

# hanna.fm

A map of what Hanna listens to. A 3D genre map, weekly charts, a shelf of records, playlists to sample, and a recommender over one listener's library.

This repository holds the website. The poller and the export import live in a separate repository, so this one never holds Spotify tokens, data files or export files.

Status: in development.

## Rules for every commit

- No credential, token, data file or export file, ever.
- Secrets live in the host's secret stores only.
- Four gates must pass at zero errors before a commit: typecheck, lint, test, build.
- Work on a branch and open a pull request. Never commit to `main`.

## Fake data for local work

`npm run db:seed-fake` fills the local Supabase stack with about 11,000 invented plays across two years. It needs Node 22.18 or later, which runs the TypeScript script without a flag. It refuses any address that is not 127.0.0.1 or localhost. A rerun replaces the fake rows: it deletes the plays whose track address is a fake one, then inserts a fresh set, so a rerun on any day leaves one set. Plays that are not fake are never touched.

`fixtures/fake-export/` holds a fake export file in the assumed Spotify format. Its keys are unverified guesses and its data is fake.

## Genre families

`config/genre-families.json` groups genre and style tags into families for the map: a `slug`, a `name`, a `color` and a list of `tags` for each. The owner edits it by hand. There is no admin screen yet. A tag sits in one family only, and each tag name is written the way the database stores it: lower case, with no space at either end and single spaces inside.

`npm run config:check` checks the file and lists every problem: a repeated slug, a color that is not hex (`#rgb` or `#rrggbb`), a tag in two families, a tag name that is not normalized, a key it does not know, and a color under 3:1 contrast (WCAG 2) against the light or the dark page background, and any two family colors under 15 apart (CIE76, a distance in CIELAB). The two backgrounds are read from `src/app/globals.css` (`--bg`), so they are written once. The error names the family, the color, the ratio and the page. The tests run the same check. The checker is `src/lib/genre-families.ts`.

The file in the repository is a draft with placeholder names and colors, built from invented seed data. The ingest repository writes a new draft from the real tags with its `propose-families` command. Copy the parts you want into this file, then rename and recolor.

## Tags in the database

Three tables hold tags: `tags` (one row per normalized name), `artist_tags` (an artist, a tag, where it came from, its vote count) and `artist_tag_fetches` (when each artist was last fetched, and whether it worked). All three have forced row-level security and no grant for the browser. The ingest repository writes them with the service role key. The source column allows `musicbrainz` and `lastfm`, so adding Last.fm needs no migration.

## Make your own

Fork it, change it, and run it for yourself, for noncommercial purposes. You will need your own:

- Supabase project, for the database.
- Spotify developer app in Development Mode. Spotify requires the app owner to have Premium.
- Copy of the companion ingest repository, which fills the database.
- Host for the Next.js site, such as Vercel.

A setup guide is not written yet. Spotify, MusicBrainz and Last.fm each have their own terms for what you may do with their data. Read them before you publish a fork.

## License

PolyForm Noncommercial 1.0.0. You may use, change and share this software for noncommercial purposes, including personal, hobby, research and educational use. You may not use it in a paid product or for commercial gain. This is a source-available license, not an open source license as the OSI defines one. See `LICENSE`.

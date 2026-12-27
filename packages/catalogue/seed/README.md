# Seed catalogue

Most games now arrive automatically (`pnpm catalogue:discover`, nightly in the worker) — see
`src/steam/`. Add a game here only to curate it: a curated entry wins over discovered data, so this
is the place to correct a release date, summary or labels.

`games.json` is the hand-curated catalogue used when IGDB credentials are not set (local
development, CI, demos). `src/seed.ts` loads it and validates it with a schema, so a typo fails
`pnpm test` with a clear message rather than importing bad data.

## Adding a game

1. Add an entry to `games` in `games.json`:

   ```json
   {
     "slug": "outer-wilds",
     "title": "Outer Wilds",
     "released": "2019-05-28",
     "kind": "main",
     "parent": null,
     "popularity": 88.4,
     "platforms": ["pc", "ps4", "xone", "switch"],
     "genres": ["adventure", "puzzle", "indie"],
     "developers": ["Mobius Digital"],
     "publishers": ["Annapurna Interactive"],
     "summary": "One or two sentences, in our own words.",
     "links": { "steam": "https://store.steampowered.com/app/753640/" },
     "tags": ["first-person", "single-player", "exploration", "mystery", "sci-fi", "3d", "esrb-e10", "pegi-7"]
   }
   ```

   - `slug`: lowercase words joined by hyphens; it becomes the URL. A game that Wikidata's import
     already added is found by its title and year and keeps its address: use the same one here, also
     when it's odd (`poke-mon-red`).
   - `released`: the game's **first** release anywhere, not a later PC port or re-release.
   - `kind`: `main`, `dlc`, `expansion`, `remake`, `remaster`, `port`, `bundle` or `other`.
     Remakes and remasters can point `parent` at the original's slug.
   - `series` (optional): the series it's in, called as Wikidata calls it ("The Legend of Zelda"), when
     another curated game is in it too. The rest come from Wikidata (`pnpm catalogue:series`).
   - `platforms` / `genres`: keys defined at the top of the file. Add a new key there first if needed.
     **The first genre is the game's main genre** and decides its card colour.
   - `tags`: labels from the vocabulary in `src/tags.ts` — perspective, players, style, setting,
     look, content (violence etc.), age rating (`esrb-*`, `pegi-*`) and awards (`goty` for The Game
     Awards' Game of the Year; older `goty-<year>` slugs are folded into it). Unknown labels fail the schema check. For Steam games we
     derived them from Steam's user tags, player modes and official ESRB/PEGI data; only add an
     age rating you can verify.
   - `popularity`: 0–100, used only for ordering. For Steam games we used
     `20 × log10(Steam review count)`, capped at 100.
   - `summary`: write it yourself; don't copy store descriptions.
   - `links`: only **exact, checked** store pages. Epic, PlayStation and Nintendo search links are
     added automatically by the app.

2. Add the cover as `apps/web/public/covers/<slug>.webp`: portrait official art, at most 600 × 900,
   WebP quality ~82. Record its source in `apps/web/public/covers/README.md`, then run
   `pnpm covers:sizes` and commit the small copies it makes.

   No official art to be had, but a game that everybody knows? Draw it a label: add a scene to
   `apps/web/scripts/labels/labels.mjs`, run `pnpm covers:labels <slug>` and `pnpm covers:sizes`, and
   write `"cover": "label"` in its entry. Draw what the game is about, never its logo or its
   characters. The game's page says that the label is ours, and any source with real art replaces it.

3. Run `pnpm db:seed` to load it locally, and `pnpm test` (a test checks every game has a cover).

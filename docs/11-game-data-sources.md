# 11 – Where every video game comes from

The question: can memcard get *every* video game — past, current and announced — from one place,
instead of adding them a few at a time? Short answer: **yes, from two sources together.**
Wikidata gives us every known game today with no key, and IGDB adds art and depth once we
register a free Twitch app. Research done October 2026.

## The candidates

| Source | Games | Upcoming games | Cover art | Bulk access | Cost and terms | Verdict |
|---|---|---|---|---|---|---|
| **Wikidata** | **~175,000** (measured: 173,406 with a name) | Yes (≈ 370 dated in the future) | Almost none (1,115 items) | A few SPARQL queries; a public mirror (QLever) returns the lot in under a minute | **CC0, public domain.** No key, no attribution required, commercial use fine | **Use now.** Complete, free, legally simplest |
| **IGDB** (Twitch) | Several hundred thousand, the industry's reference | Yes, with release dates per platform | Yes, for nearly every game | Page the API 500 at a time, then webhooks or `updated_at` for changes. Staff recommend exactly this | Free for commercial use since the Twitch acquisition; needs a Twitch developer app. 4 requests/s | **Use when keys exist.** Best data. Our IGDB provider is ready (`pnpm catalogue:import`) |
| **Steam store** | Steam's own catalogue (~120,000 Wikidata games link to it) | Yes (coming-soon pages) | Yes, official capsules | Batch store API, 100 games per call, no key | Public but undocumented endpoints; art belongs to publishers | **Use for art**: fills covers, summaries and labels for Wikidata games that are on Steam |
| **RAWG** | 350,000–500,000+ | Yes | Yes (screenshots) | Paged API, key required | Free under 100k monthly users / 500k page views, with a link back on every page using it; forbids building a RAWG clone | Fallback if IGDB terms change |
| **MobyGames** | Very complete for older games | Partly | Yes | 360 requests/hour | Free only for non-commercial use; commercial by arrangement | Not for a bulk mirror |
| **Giant Bomb** | Large | Yes | Yes | 200 requests/resource/hour | Non-commercial; commercial by permission | Not for a bulk mirror |
| **Full dumps (IGDB)** | All | — | — | Daily dumps | Only for IGDB "data partners" | Not available to us |

## What we built

```mermaid
flowchart LR
    WD[Wikidata via QLever<br/>~175k games, weekly] --> DB[(memcard catalogue)]
    ST[Steam store API<br/>art, summary, labels] -->|daily, games missing art or labels| DB
    SD[Steam discovery<br/>charts, daily] --> DB
    IG[IGDB<br/>when Twitch keys exist] --> DB
    SEED[Curated seed<br/>212 games] --> DB
```

- **`pnpm catalogue:wikidata`** imports every game in Wikidata: title, first release date,
  platforms (45 mapped, from the PDP-era to Switch 2), genres and labels (≈ 40 genre items mapped),
  developers, publishers, its Steam page and a notability score (how many Wikipedias have an article
  on it). About **3 minutes** and **~300 MB** for the whole catalogue in Postgres, or **~390 MB**
  once Steam has added art and a dozen labels a game, of Neon's free 1 GB.
  It ends with the genres it has no word for and how many games are left without any because of it:
  what to add next to `WIKIDATA_GENRES`.
- **`pnpm catalogue:series`** asks Wikidata which of our games are part of a series, and of the one
  that series is part of ("Super Mario" is in "Mario"). Run it after the import; it takes seconds. A
  series needs two games of ours. Wikidata knows them all, so a game leaves a series when Wikidata
  says so, except the curated ones, whose series the seed names. If it suddenly knows half of what we
  have, nothing changes and the job fails.
- **`pnpm catalogue:covers`** fills cover art, a summary, genres and labels from Steam for games
  that have a Steam page but no art, or none of the labels Steam gives nearly every game
  (single-player, co-op, split screen): ≈ 1,000 games per 10 s. It only *adds*: titles, dates and
  platforms from Wikidata stay.
  A game that stays without art or labels is asked about again after six days, not every day
  (`game_links.asked_at`).
- **`pnpm catalogue:releases`** asks Steam about the games whose release date may still change: those
  to come, just out or known only by the year, and those someone waits for that should be out by now.
  Steam shows an exact day or a delay long before Wikidata does. Run it after Wikidata's import; it
  takes seconds. A date that says more is never replaced by one that says less, nor a release on a
  console by a later one on Steam (`betterDate` in `core/releases.ts`).
- **Players' own games:** what someone has on Steam, or on their wishlist there if they bring it, is
  looked up in Steam's store when we don't know it: out yet or not, and however few reviews it has.
- **Prices** are only for players who asked what's on sale on their wishlist: once a day, about
  those games and in those countries (`checkSales` in `core/sales.ts`). They come from the same place
  as the rest of what Steam says of a game, `best_purchase_option`, which Valve doesn't document:
  `pnpm catalogue:sales ES` says whether it's still as we read it, and runs every night.
- **Trust order** when sources overlap: curated seed > IGDB > Steam > Wikidata. Wikidata never
  overwrites a richer description; it only records that it knows the game. Platforms accumulate
  across sources, so a Steam refresh can't erase a game's consoles.
- **Genres and labels are taken away only by a source that knows them all** (the seed and Steam), or
  by the only one that has described the game. Wikidata knows a few and IGDB no looks or age ratings,
  so what they leave out says nothing: on a game that someone else has described, or whose art Steam
  filled in, they only add. (Until December 2026 the Sunday import took away what Steam had said about
  120,000 games, and nothing brought it back.)
- **What doesn't belong is removed:** software and tools (Steam store type 6, or
  "Software"/"Utilities" among the top tags: Wallpaper Engine, OBS) and adult-only games (Steam's
  adult-only descriptor, explicit top tags, or an explicit Wikidata title). Mature mainstream games
  (Cyberpunk 2077, Rust, Baldur's Gate 3) stay. A game is only ever deleted if nobody has logged,
  queued, pinned, listed or recommended it and no source more trusted than the one judging it knows it (`pruneGames`);
  deletions are remembered (`catalogue_exclusions`) so the weekly import doesn't bring them back.
- **Gaps are filled from every source:** when a more trusted source describes a game, other sources
  still add platforms (Minecraft: 5 → 16) and fill a missing release date, genre or summary.
- **Duplicates** are matched by Steam page, then by title + release year. In a full test import
  159 of the 169 curated games of the time and every famous title tried were recognised, not duplicated.
- **Browse** shows games with art first, keeps unreleased games out of *Newest*, and has a
  **Coming soon** tab. Everything is searchable (search uses the trigram index: ~15 ms at 175k games).
- **Kept current**: the worker refreshes Wikidata weekly, and dates, covers and labels daily; on Vercel (no worker),
  the `Catalogue` GitHub workflow does the same once a `CATALOGUE_DATABASE_URL` secret is set.

## Limits to know

- Wikidata has no cover art and no descriptions. Games not on Steam (console exclusives, very old
  games, phone games) show a scene of their genre until IGDB is connected. Only the famous ones, with
  articles in about 15 Wikipedias, are in Browse and the other lists (`presentable` in `core/games.ts`).
  Search and people's own lists show every game.
- A game without a summary shows the start of its English Wikipedia article, found through its
  Wikidata id (`fetchWikipediaIntro`). The page asks for it when someone opens it, keeps the answer
  for 30 days and works without it. It's credited on the page and never saved as the game's
  `summary`: the text is CC BY-SA, and a better source should still fill the gap.
- Year-only dates in Wikidata (common for announced games) are stored as 1 January of that year, and
  those of games Steam says are still to come as 31 December, so that they stay among those to come.
  Both mean "only the year" everywhere (`onlyYear`, `surelyOut` in `core/release-dates.ts`): lists
  don't take them for new releases on 1 January, and pages show the year alone.
- Wikidata's coverage of tiny indie releases is thinner than Steam's or IGDB's; Steam discovery
  still adds popular ones daily.
- QLever is a research service run by the University of Freiburg, which gives each of us some 30
  seconds of its time a minute. So the import asks for one thing at a time, waits when it's told to
  (429) and asks again when an answer stops half-way; one big question about everything failed on 27
  December 2026. If it's down for longer, the import fails safely (nothing changes) and the next run
  retries; `WIKIDATA_SPARQL_URL` can point elsewhere.
  Wikidata's own endpoint stops queries at 60 s, too short for the whole catalogue in one go.
- Cover art and Steam store text belong to their publishers — the same caveat as in
  [10](10-risks-legal.md).

## Next step for full coverage

Create a Twitch developer app (free), set `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET`, and run
`pnpm catalogue:import`. IGDB then supplies art and summaries for console and older games, and its
webhooks (or the nightly `updated_at` sync already in the worker) keep everything current.

## Sources

- [IGDB API documentation](https://api-docs.igdb.com/) and [IGDB on Twitch's developer forum: storing all games locally](https://discuss.dev.twitch.com/t/igdb-store-all-games-in-local-database/47241)
- [IGDB API changelog: webhooks](https://headwayapp.co/igdb-api-changelog/webhooks-40623) · [It's here, the new IGDB API (free tier)](https://medium.com/igdb/its-here-the-new-igdb-api-f6ad745b53fe) · [Commercial use of IGDB API](https://discuss.dev.twitch.com/t/commercial-use-of-igdb-api/23567)
- [Wikidata Query Service](https://query.wikidata.org/) · [QLever Wikidata endpoint](https://qlever.dev/wikidata) · Wikidata is [CC0](https://www.wikidata.org/wiki/Wikidata:Licensing)
- [RAWG API terms summary](https://providers.apievangelist.com/providers/rawg/) · [MobyGames API](https://mobygames.com/info/api) · [Giant Bomb API](https://giantbomb.com/posts/giant-bomb-api-now-available)
- Counts measured live against Wikidata on 1–2 October 2026 (`?g wdt:P31 wd:Q7889`).

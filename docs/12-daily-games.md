# Daily games

The Daily tab has one shared puzzle per UTC day, and anyone can play it: shared results
lead there. It has three formats: a five-letter gaming word, written clues for a
recognisable game or character, and a partly revealed catalogue cover. Audio is a
reserved challenge kind; no audio is included or served.

## Playing without an account

Visitors share a copy of `/daily` that lasts longer than a day, so the puzzle isn't in it:
the browser asks `GET /api/v1/daily` for the one of the day, which the CDN keeps until
midnight UTC. Their guesses stay in the browser (`components/daily/kept-guesses.ts`).
`POST /api/v1/daily` works out what they show from the start each time and saves nothing
(`playAsVisitor`). When the visitor signs up or signs in, `/daily` gives those guesses to
the account, unless it has started the puzzle by itself (`keepVisitorGuesses`).

## Local testing

After updating this branch, run `pnpm db:migrate && pnpm db:migrate:test` once, then
`pnpm dev`. Open `/daily`. The local development server alone accepts
`?date=YYYY-MM-DD`; signed in, Previous day, Next day and Today links are shown on the page.
For example, 2026-10-04 is written clues, 2026-10-05 is a cover, and 2026-10-06 is
a five-letter word. Each date has its own saved attempts, so changing the test date
does not erase progress. Production ignores the date parameter.
Use **Reset my test progress** to clear your own local daily attempts and points
across all dates; the shared puzzles and other users' results remain in place.
The reset control and server action are disabled outside development.

Challenges are stored in `daily_challenges` on first visit and remain stable after
that. Answers and clues are authored in `packages/core/src/daily-content.ts`; the
database row freezes the selected content for a date. Add fresh reviewed entries
before the initial pools repeat: clue entries recur after 48 days, cover entries
after 56 days, and five-letter words after 96 days. Avoid obscure characters,
duplicate answers and covers whose titles are obvious in the revealed tiles.

Each player gets at most six guesses. The server validates and saves every guess in
`daily_progress`, and awards 60, 50, 40, 30, 20 or 10 points for a correct answer
on attempt one through six. Monthly leaderboards sum points, with the personal board
including the viewer and accounts they follow. The global board shows five users.

Vercel previews share the production database and do not run migrations. Daily
routes and navigation are disabled when `VERCEL_ENV=preview`; test database changes
locally. A production merge applies the migration through the existing Vercel build.
Review rights for the existing catalogue covers before public launch, as described
in `docs/10-risks-legal.md`.

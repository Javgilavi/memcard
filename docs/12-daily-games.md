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

## Challenges

A shared link ends in how its sender did: `/daily#2-2026-12-26` (two tries; `x` is none), and
`/daily#ana-2-2026-12-26` when they pressed "Challenge a friend", which signs it. What comes
after the # stays in the browser (`components/daily/challenge.tsx`), so there's nothing to
store and the page is still one copy for everyone. Anyone can write such a link by hand:
it only ever shows a handle and a number.

## The evening reminder

Players can ask for it in Settings → Notifications (`daily_reminders`, `core/daily-reminders.ts`).
The hourly job (`/api/cron/accounts`) sends it as a notification to their devices, from 7 in the
evening in the time zone of their browser. Not when they've finished the puzzle, and not after three
days without playing: then it waits until they're back.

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
that: the database row freezes the selected content for a date. Out of every four days,
one has clues, one a word and two a cover.

## Adding puzzles

Words and covers are in `packages/core/src/daily-content.ts`, clues in `daily-clues.ts`.
Each list is played in its order from 27 December 2026 on, and starts again after its
last entry: the covers on 9 November 2027, the clues on the 20th, and the words in May
2028. **Add new entries at the end, before that happens;** anywhere else they would
move what is already planned.

- **Clues:** six about a game or a character, from hard to easy. The first ones shouldn't
  say it to everyone, and only the last may come close to the name. Check every fact.
- **Covers:** any curated game with a cover (`packages/catalogue/seed`). Say where its title
  is (`top`, `middle` or `bottom`): one more part of the cover opens with each guess, and
  those where the title is come last. Leave out covers that are only a title.
- **Words:** five letters that people who play games know.
- What else an answer may be called goes with it as an alias ("BOTW"). These need none:
  capitals, accents, punctuation, "the" in front, Roman or Arabic numbers, and which edition
  it is (`normalizeAnswer`).

`packages/core/test/daily-content.test.ts` checks that nothing repeats and every game exists.

## Rules

Each player gets at most six guesses. The server validates and saves every guess in
`daily_progress`, and awards 60, 50, 40, 30, 20 or 10 points for a correct answer
on attempt one through six. Monthly leaderboards sum points, with the personal board
including the viewer and accounts they follow. The global board shows five users.

A wrong guess that's another game of the same series says so, and counts as a try like any
other. A day counts for the days in a row once its puzzle is finished, solved or not
(`getDailyRecord`); the row is alive until the end of the day after its last one.

Vercel previews share the production database and do not run migrations. Daily
routes and navigation are disabled when `VERCEL_ENV=preview`; test database changes
locally. A production merge applies the migration through the existing Vercel build.
Review rights for the existing catalogue covers before public launch, as described
in `docs/10-risks-legal.md`.

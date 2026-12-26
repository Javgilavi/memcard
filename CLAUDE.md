# memcard — notes for Claude Code

A social game diary (Letterboxd for games). Read `CONTRIBUTING.md` first; it is the source of truth
for structure and conventions. This file is the short version plus the traps.

## Setup and commands

Node 22 via nvm (`source ~/.nvm/nvm.sh && nvm use` in every new shell), pnpm 10, Docker for Postgres.
Production (https://thememcard.com) runs on Vercel with a Neon database (`docs/deploy.md`): merging into
`main` deploys within about 5 minutes, migrations included. Settings go in Vercel's environment variables.
`deploy/` is a ready but unused setup for an own server; keep it working (`docs/deploy-server.md`).

| | |
|---|---|
| `pnpm bootstrap` | Postgres up, migrate dev + test databases, seed 169 curated games |
| `pnpm dev` | Web app on :3000 |
| `pnpm lint` / `pnpm format` | Biome. **Run before every commit** — CI fails on lint |
| `pnpm typecheck` / `pnpm test` | Vitest against the real `memcard_test` database |
| `pnpm e2e` | Playwright: flows, axe accessibility, speed budgets (builds needed: `pnpm build` first) |
| `pnpm db:generate` | After changing `packages/db/src/schema.ts` — commit the migration |
| `pnpm catalogue:discover` | Live Steam/SteamSpy discovery |
| `pnpm catalogue:wikidata` / `catalogue:series` / `catalogue:releases` / `catalogue:covers` | Every game from Wikidata (~175k, 3 min) and its series, then Steam's dates and art |

## Rules

- **Business logic lives in `packages/core`.** Pages, server actions, API routes and the worker call it.
  Client components import only the pure entries
  `@memcard/core/{ratings,avatars,stores,genres,import-choices,release-dates}` or `import type`.
- Every core function gets a test in `packages/core/test` against the real test database.
- External services (Steam, Riot, IGDB) are wrapped in `packages/catalogue` or `packages/integrations`
  and tested with a fake `fetch` — tests never touch the network.
- User-facing text goes through `t()` and `apps/web/src/messages/en.json`.
- An action that notifies a player ends with `pushNewsAfter()` (`lib/push.ts`), for those who want it on their phone.
  One that writes in the player's own diary hands its `news` to `tellDiscordAfter()` (`lib/discord.ts`).
- Secrets only in `.env` (gitignored). Users' API keys are stored encrypted (`encryptSecret`).
- Never scrape sites without an API meant for it (Epic, PlayStation, Xbox, Backloggd). See `docs/10-risks-legal.md`.
- Imports never overwrite what a user chose: statuses, ratings, reviews.
- Catalogue trust order: curated seed > IGDB > Steam > Wikidata. Dedupe by store link, then title +
  year. Platforms accumulate across sources, and genres and labels are only taken away by a source that knows
  them all: Wikidata's import once wiped Steam's from 120,000 games. `storeGames` is batched — keep it a fixed
  number of statements per page (bulk imports run against a remote database). See `docs/11`.
- A release date on 1 January or 31 December only says the year (`onlyYear`): never "out since New Year". Whether
  a game is out: `isOut` in queries, `surelyOut` elsewhere.
- Removing games: only through `pruneGames` (skips anything a user logged/queued/pinned/listed/recommended or a source
  more trusted than the remover knows; records `catalogue_exclusions` so imports don't re-add it). "Adult" means adult-only (Steam descriptor 3, explicit top tags), never "has a Nudity
  tag" — that removed Rust and Kingdom Come once.

## Traps we already fell into

- **Motion:** only the clicked card gets a view-transition name (`MorphLink`). Grids that change in
  place stay mounted with stable keys; remounting makes every cover fly. No `loading.tsx` on routes
  that morph.
- **Turbo caches tests** unless `cache: false` — it is off for `test`; keep it that way.
- **Database on Vercel:** functions freeze between requests and their connections die. `getDb()` closes idle ones
  first (`attachDatabasePool`); never query while a module loads (that's why auth is `getAuth()`, not a constant).
- **A quiet site sleeps,** and the first visit waits for everything its page imports. Heavy parts stay out of pages
  (`e2e/waking-up.spec.ts`): Better Auth comes from `loadAuth()` (setting it up wakes the database, which visitors don't
  need), `sharp` and `next/og` are imported where something gets drawn, and one part of integrations from
  `@memcard/integrations/{crypto,discord,email,push-keys,web-push}`. Route globs in `next.config.ts` read brackets as
  wildcards: `/**/opengraph-image` works, `/games/[slug]/opengraph-image` matches nothing and says nothing.
- **Vercel's free limits** (they paused the site in Nov 2026): links come from `@/components/ui/link` (Next's own
  asks the server for every link on screen) and covers from `CoverImage` (next/image bills every size of every
  cover). Lint enforces both; `e2e/hosting-costs.spec.ts` counts the requests. New curated cover: `pnpm covers:sizes`.
- **Most visitors are crawlers.** Signed-out pages are shared copies (`VISITOR_PAGES` in `next.config.ts`): render nothing
  personal in them, clear them whenever something they show is added, changed or taken back (`lib/visitor-copies.ts`,
  tested in `e2e/visitor-copies.spec.ts`: they last for hours, so that the database can sleep), and send visitors to sign
  in with `SignInLink`, never a link with its own `?next=` per game. Only the
  programs named in `lib/crawlers.ts` read the catalogue (it says where else a name goes).
  Clicks that no browser makes get `app/browser-check` instead of the page: keep `public/sw.js` preloading pages.
- **`searchParams` can be arrays** (`?q=a&q=b`): read them through `firstValues()`.
- **React empties a form after every send,** also when it failed. Forms use `useForm` (`components/ui/use-form.ts`),
  which keeps what's in them and says when the connection is gone. Buttons use `useSend`, and one-button forms
  `ActionForm`: with React's own, a tap without a connection replaces the page with an error. Lint enforces the hooks.
- Biome reformats files: re-read before scripted string replacements, and verify they applied.
- `next start` keeps serving an old build: rebuild before `pnpm e2e`, and stop stray servers by PID
  (`ss -ltnp`), never with `pkill -f` patterns.
- Contrast: text on genre frames and on `bg-signal` must stay ≥ 4.5:1 (tested). Don't fade text with
  `opacity-*`; use `text-ink-muted`.

## Agents

`.claude/agents/` has focused helpers: `code-reviewer` (before a PR), `catalogue-curator`
(game data quality), `release-checker` (before merging to main), `integration-doctor` (Steam/Riot
sync problems). The GitHub workflow `claude-review.yml` runs the reviewer on every PR when the
`ANTHROPIC_API_KEY` secret is set; `@claude` in a comment runs `claude.yml`.

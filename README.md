# Memcard (working name)

> A diary for the games you play. Log them, rate them, write about them, and see what your friends are playing.

This repo holds the plan (`docs/`) and the app itself.

**Status:** v0.1 — foundations, the logging loop, browse, follows and a friends feed, avatars and personal stats · see [progress](docs/06-tasks.md)

New here? Read [CONTRIBUTING.md](CONTRIBUTING.md) for how the code is organised and how to add a feature.

## Read this first: the 2-minute version

1. **The idea already exists.** "Letterboxd for video games" is a crowded category: Backloggd (reported ~650K users), GG, Grouvee, Infinite Backlog, HowLongToBeat, Glitchwave and others. We are not first. See [01 – Viability](docs/01-viability.md).
2. **It is still worth building, under conditions.** The leader is run by one developer, has no native mobile app and no public API, and none of the incumbents treat a game as something you play over *weeks* rather than watch in one sitting. There is room for a better product, not for a copy.
3. **It is cheap to try.** A working public version can run for roughly €10–40 per month. The real cost is our time: about 5 months part-time for two people to reach a public v1.
4. **It will not make real money for a long time.** Realistic conversion is well under 1% of users paying ~€20/year. Treat it as a passion project that can pay its own bills, and that becomes a business only above ~100K active users.
5. **Biggest risk is not technical.** It is (a) getting people to switch from Backloggd, and (b) our dependence on a third-party game database (IGDB) whose commercial terms we must confirm before charging anyone.

**Verdict: viable as a side project with a sharp angle. Not viable as "the first one" or as a quick income source.**

## Documents

| # | Document | What it answers |
|---|----------|-----------------|
| 01 | [Viability and competitors](docs/01-viability.md) | Does it exist already? Where is the gap? Should we do it? |
| 02 | [Product requirements](docs/02-product-requirements.md) | What exactly are we building, and what are we not building? |
| 03 | [Architecture](docs/03-architecture.md) | Tech stack, data model, how the pieces fit |
| 04 | [Infrastructure and DevOps](docs/04-infrastructure-devops.md) | Servers, costs, deployments, how we ship |
| 05 | [Roadmap and releases](docs/05-roadmap-releases.md) | What ships when |
| 06 | [Task backlog](docs/06-tasks.md) | Concrete tasks, in order, ready to split between us |
| 07 | [Monetization](docs/07-monetization.md) | How and when to add subscriptions |
| 08 | [AI and MCP](docs/08-ai-and-mcp.md) | LLM features and an MCP server on top |
| 09 | [Brand and design](docs/09-brand-design.md) | Name, logo, colours, type — our own identity |
| 10 | [Risks and legal](docs/10-risks-legal.md) | What can kill it, and what the law requires |

Logo concept: [`design/logo-concept.svg`](design/logo-concept.svg)

## Decisions we need to make together

These block the start of development. Each has a recommendation in the linked document.

| Decision | Recommendation | Where |
|----------|----------------|-------|
| Do we go ahead at all? | Yes, after a 2-week validation (landing page + 15 conversations) | [01](docs/01-viability.md#validate-before-building) |
| What is our angle? | The *play diary*: sessions over time, mobile-first, open API | [01](docs/01-viability.md#where-the-gap-is) |
| Name | "Memcard" is a working name; domain and trademark not confirmed | [09](docs/09-brand-design.md#name) |
| Hosting | Managed (Vercel + Neon) to start, portable to a VPS later | [04](docs/04-infrastructure-devops.md) |
| Who owns what | One of us leads product/frontend, the other data/backend | [06](docs/06-tasks.md#splitting-the-work) |
| Legal owner | Decide who holds domain, accounts and IP before launch | [10](docs/10-risks-legal.md#between-the-two-of-us) |

## Running it locally

You need Node 22+ (`nvm use` reads `.nvmrc`), pnpm 10 and Docker.

```bash
pnpm install
cp .env.example .env        # then set BETTER_AUTH_SECRET: openssl rand -base64 32
pnpm bootstrap              # starts Postgres in Docker, runs migrations, imports the seed catalogue
pnpm dev                    # web on http://localhost:3000 and the background worker
```

| Command | What it does |
|---------|--------------|
| `pnpm lint` / `pnpm format` | Biome check / fix |
| `pnpm typecheck` | TypeScript across all packages |
| `pnpm test` | Unit and database tests (needs `pnpm db:up`) |
| `pnpm build` then `pnpm e2e` | Production build, then Playwright on phone and desktop sizes |
| `pnpm db:generate` | New migration after editing `packages/db/src/schema.ts` |
| `pnpm catalogue:import` | Import from IGDB when `TWITCH_CLIENT_ID`/`SECRET` are set, else the seed |

### Code map

| Path | What lives there |
|------|------------------|
| `apps/web` | Next.js site: pages (`src/app`), components (`src/components`), server actions, `/api/v1`, auth, uploads |
| `apps/worker` | Scheduled jobs (pg-boss): IGDB sync, stats repair |
| `packages/core` | All business rules. Apps call these; nothing else touches the database. |
| `packages/db` | Drizzle schema, migrations, test helpers |
| `packages/catalogue` | Game data providers (IGDB, seed), store-link parsing, the importer, and `seed/games.json` |

## How we work in this repo

- `main` is always deployable. Work happens on short branches and merges through pull requests reviewed by the other person.
- Decisions that change the plan go into the relevant document in the same pull request, so the docs stay true.
- Tasks in [06](docs/06-tasks.md) move to GitHub Issues once we commit to starting.

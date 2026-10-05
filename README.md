<p align="center">
  <img src="docs/assets/banner.webp" alt="memcard — Save what you played. A diary for the games you play." width="100%">
</p>

<p align="center">
  <strong>A diary for the games you play.</strong><br>
  Log every playthrough, keep notes while you play, rate in blocks, and see what your friends are playing.
</p>

<p align="center">
  <img alt="Status: early prototype" src="https://img.shields.io/badge/status-early%20prototype-e5482d?style=flat-square">
  <img alt="Version 0.1" src="https://img.shields.io/badge/version-0.1-1b1a17?style=flat-square">
  <img alt="Private preview" src="https://img.shields.io/badge/access-private%20preview-1f7a74?style=flat-square">
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-1b1a17?style=flat-square">
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-17-1f7a74?style=flat-square">
</p>

---

> [!WARNING]
> **This is an early prototype (v0.1), not a finished product.** It runs on your own computer,
> nothing is deployed, and the database, features and design will change — sometimes in ways that
> reset your local data. There is no email verification or password reset yet, and cover art is
> official publisher artwork used only for this private preview. Please don't share it publicly yet.

## What is memcard?

**memcard** is a social diary for video games, in the spirit of what Letterboxd is for films — with
its own identity and one important difference: **games are played over weeks, not watched in an
evening.** So memcard is built around the *playthrough* ("a save") and the *sessions* inside it,
not just a single rating on a finish date.

With memcard you can:

- **Save a play.** Mark a game finished, playing, paused or dropped; rate it in half-blocks (½ to 5);
  add dates, platform, a replay flag, and a review with an optional spoiler warning.
- **Keep a play diary.** Add dated sessions to a save — "2h, finally beat Margit" — and read your
  history back month by month.
- **Build your queue.** Tap Queue, Wishlist, Playing… on any game to track what's next.
- **Connect Steam and League of Legends, and your diary fills itself.** Sign in through Steam and
  every game you've played arrives with its total hours; from then on, each sync (every 6 hours, or
  *Sync now*) turns new playtime into dated diary sessions. Private Steam profile? Add your own
  Steam Web API key. Connect a Riot ID and your League matches become daily sessions ("3 matches · 2
  wins · Jinx, Ahri"). Epic Games has no API for this yet, so it isn't supported.
- **Every video game, past and announced — about 175,000.** The catalogue comes from Wikidata
  (public domain), refreshed weekly, with cover art, summaries and labels filled in from Steam;
  168 hand-curated games and Steam's charts sit on top. Browse by genre, platform or label (games
  with art first, plus a *Coming soon* tab), and jump to each game's Steam page (or a search on
  Epic, PlayStation, Xbox and Nintendo stores).
- **See what a game is before you play it:** every game carries labels — perspective (first- or
  third-person…), players (co-op, PvP…), style (open world, soulslike, roguelike…), setting, look,
  content (violence, language…), official ESRB/PEGI age ratings, and Game of the Year awards.
  Cards are coloured by genre, and award winners get a holographic card.
- **Follow friends** and see what they finish and what they thought, in your home feed.
- **Make the profile yours:** everyone starts as the pixel invader; pick another pixel avatar or
  upload your own picture, four "slots" for the games
  that define you, and a stats page with your years, genres, platforms and ratings.

It's designed phone-first, has a light and a dark theme that follow your system, and small
animations (cards lift, covers glide into their page, tabs slide) that switch off if your system asks
for reduced motion.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/assets/screens/home.webp" alt="Home: now playing and the friends feed"><br><sub><b>Home</b> — what you're playing and what friends finished</sub></td>
    <td width="50%"><img src="docs/assets/screens/browse.webp" alt="Browse: genre filters and framed game cards"><br><sub><b>Browse</b> — cards coloured by genre, foil for Game of the Year</sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screens/game.webp" alt="Game page with status buttons and store links"><br><sub><b>Game page</b> — one-tap status, "Save a play", where to play</sub></td>
    <td><img src="docs/assets/screens/profile.webp" alt="Profile with pixel avatar and four slots"><br><sub><b>Profile</b> — avatar, counts, your four slots</sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screens/labels.webp" alt="Game labels grouped by kind"><br><sub><b>Labels</b> — perspective, players, style, content, age rating, awards</sub></td>
    <td><img src="docs/assets/screens/stats.webp" alt="Personal stats charts"><br><sub><b>Stats</b> — games per year, ratings, genres</sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="docs/assets/screens/phone.webp" alt="Game page on a phone" width="30%"><br><sub><b>On a phone</b> — bottom tab bar, thumb-friendly</sub></td>
  </tr>
</table>

## Install and run it

It takes about ten minutes the first time. You need a Mac, Linux, or Windows with WSL.
**On Windows, follow [docs/windows.md](docs/windows.md)**: a step-by-step guide from a fresh PC.

### 1. Install the tools (once per computer)

| Tool | Why | How |
|------|-----|-----|
| **Git** | Download the code | Usually already installed. Check with `git --version`. |
| **Docker** | Runs the database for you | [Docker Desktop](https://www.docker.com/products/docker-desktop/), or Docker Engine on Linux. Make sure it's running. |
| **Node.js 22** | Runs the app | Easiest with [nvm](https://github.com/nvm-sh/nvm): `nvm install 22` |
| **pnpm 10** | Installs the code libraries | `npm install -g pnpm@10` |

### 2. Get the code and set it up

```bash
git clone git@github.com:Javgilavi/memcard.git     # or: git clone https://github.com/Javgilavi/memcard.git
cd memcard
nvm use                    # switches to Node 22 (reads .nvmrc)

pnpm install               # downloads the libraries (a few minutes the first time)
cp .env.example .env       # your local settings file
```

Open `.env` and replace `change-me` after `BETTER_AUTH_SECRET=` with a random value. Generate one with:

```bash
openssl rand -base64 32
```

Optional: to connect Steam libraries, add a free Steam Web API key from
[steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey) as `STEAM_API_KEY=` in `.env`
(players can also add their own key in Settings). For League of Legends, add a Riot key from
[developer.riotgames.com](https://developer.riotgames.com) as `RIOT_API_KEY=` (development keys
expire every 24 hours).

Then create the database and load the games:

```bash
pnpm bootstrap             # starts Postgres in Docker, creates the tables, imports 169 curated games
pnpm catalogue:discover    # optional: ~700 popular games from Steam's charts (about 15 seconds)
pnpm catalogue:wikidata    # optional: every known video game, ~175,000 (about 3 minutes)
pnpm catalogue:covers      # then: cover art from Steam (~20 minutes for all; --limit 5000 to try)
```

### 3. Start it

```bash
pnpm dev
```

Open **http://localhost:3000**. Stop it with `Ctrl + C`. Next time, `pnpm dev` is all you need
(start Docker first).

<details>
<summary><b>Something went wrong?</b></summary>

| Problem | Fix |
|---------|-----|
| `No package.json found` | You're in the wrong folder — `cd memcard` first. |
| `node -v` shows 18 or older | Run `nvm use` in the project folder (or open a new terminal after installing nvm). |
| `pnpm: command not found` | `npm install -g pnpm@10` (after `nvm use`). |
| Database connection errors | Docker isn't running, or run `pnpm db:up`. |
| Port 3000 already in use | Stop the other app, or run `pnpm --filter @memcard/web dev --port 3001`. |
| Want a clean slate | `pnpm db:down`, then `docker volume rm memcard_pgdata`, then `pnpm bootstrap`. **Deletes your local data.** |

</details>

### Put it online

To open memcard from your phone or any computer, deploy it for free on Vercel with a Neon
database. The step-by-step guide is [docs/deploy.md](docs/deploy.md).

## How to use it

1. **Create an account** — "Create account" top right. Pick a display name and a handle (your
   profile address, e.g. `/u/ana`). Nothing is sent anywhere; it all lives in your local database.
2. **Find a game** — type in the search box at the top (typos are fine), or open **Browse** and
   filter by genre or platform.
3. **Save a play** — on a game page, press **Save a play**. It defaults to *Finished today*: tap a
   rating and press Save. Add a review, dates or platform if you like.
4. **Keep a diary while you play** — on the save's page, add a session with the date, hours played
   and a note. Your **Diary** lists everything by month.
5. **Track what's next** — use the status buttons on any game (**Queued**, **Wishlist**,
   **Playing**…). Your **Queue** tab shows each list.
6. **Make your profile yours** — in **Settings**, choose a pixel avatar or upload a picture, and pick
   your four **slots**. Your **Stats** tab fills up as you log.
7. **Connect your accounts** — in **Settings → Connected accounts**, press **Sign in through Steam**
   (you sign in on Steam's own site; memcard never sees your password) or enter your Riot ID. Your
   played games, hours and sessions are imported, and new play keeps arriving by itself. Imported
   sessions are marked *Steam* or *League*; your own statuses, ratings and reviews are never
   overwritten.
8. **Follow someone** — open their profile (click their name on any review) and press **Follow**.
   Their saves appear under *From people you follow* on your home page.

To try the social side on one computer, create a second account in a private browser window.

## Where things are

| | |
|---|---|
| [**CONTRIBUTING.md**](CONTRIBUTING.md) | How the code is organised, the rules we keep, how to add a feature end to end |
| [**docs/**](docs/) | The plan: viability, requirements, architecture, roadmap, tasks, monetization, AI/MCP, brand, risks |
| [**docs/06-tasks.md**](docs/06-tasks.md) | What's done and what's next |
| [**packages/catalogue/seed/**](packages/catalogue/seed/) | The game catalogue and how to add games |

<details>
<summary><b>Developer commands and code map</b></summary>

| Command | What it does |
|---------|--------------|
| `pnpm dev` | Web app on :3000 plus the background worker, reloading on changes |
| `pnpm lint` / `pnpm format` | Check / fix code style (Biome) |
| `pnpm typecheck` | TypeScript across all packages |
| `pnpm test` | Unit and database tests (needs `pnpm db:up`) |
| `pnpm build` then `pnpm e2e` | Production build, then browser tests on phone and desktop sizes |
| `pnpm db:generate` | New migration after editing `packages/db/src/schema.ts` |
| `pnpm db:migrate` / `pnpm db:seed` | Apply migrations / reload the seed catalogue |
| `pnpm catalogue:discover` | Discover popular games on Steam and import them (no API key; also runs nightly in the worker) |
| `pnpm catalogue:wikidata` | Import every video game in Wikidata (~175,000; no key; weekly in the worker) |
| `pnpm catalogue:covers` | Cover art, summaries and labels from Steam for games without art (`--limit N`) |
| `pnpm catalogue:import` | Import from IGDB when `TWITCH_CLIENT_ID`/`SECRET` are set, else the seed |
| `pnpm preview` | Production build + start: much faster than `pnpm dev` for trying the app |

| Path | What lives there |
|------|------------------|
| `apps/web` | Next.js site: pages (`src/app`), components (`src/components`), server actions, `/api/v1`, auth, uploads |
| `apps/worker` | Scheduled jobs (pg-boss): IGDB sync, stats repair |
| `packages/core` | All business rules. Apps call these; nothing else touches the database. |
| `packages/db` | Drizzle schema, migrations, test helpers |
| `packages/catalogue` | Game data providers (IGDB, seed), store-link parsing, the importer, `seed/games.json` |

</details>

## The plan behind it

<details>
<summary><b>The 2-minute version of the research</b></summary>

1. **The idea already exists.** "Letterboxd for video games" is a crowded category: Backloggd
   (reported ~650K users), GG, Grouvee, Infinite Backlog, HowLongToBeat, Glitchwave and others.
   See [01 – Viability](docs/01-viability.md).
2. **It is still worth building, under conditions.** The leader is run by one developer, has no
   native mobile app and no public API, and none treat a game as something you play over *weeks*.
   There is room for a better product, not for a copy.
3. **It is cheap to try.** A public version can run for roughly €10–40 per month. The real cost is
   our time.
4. **It will not make real money for a long time.** Realistic conversion is well under 1% of users
   paying ~€20/year.
5. **Biggest risk is not technical:** getting people to switch, and our dependence on IGDB, whose
   commercial terms we must confirm before charging anyone.

**Verdict: viable as a side project with a sharp angle.**

</details>

| # | Document | What it answers |
|---|----------|-----------------|
| 01 | [Viability and competitors](docs/01-viability.md) | Does it exist already? Where is the gap? |
| 02 | [Product requirements](docs/02-product-requirements.md) | What we're building, and what we're not |
| 03 | [Architecture](docs/03-architecture.md) | Tech stack, data model, how the pieces fit |
| 04 | [Infrastructure and DevOps](docs/04-infrastructure-devops.md) | Servers, costs, deployments |
| 05 | [Roadmap and releases](docs/05-roadmap-releases.md) | What ships when |
| 06 | [Task backlog](docs/06-tasks.md) | Concrete tasks and progress |
| 07 | [Monetization](docs/07-monetization.md) | How and when to add subscriptions |
| 08 | [AI and MCP](docs/08-ai-and-mcp.md) | LLM features and an MCP server |
| 09 | [Brand and design](docs/09-brand-design.md) | Name, logo, colours, type, motion |
| 10 | [Risks and legal](docs/10-risks-legal.md) | What can kill it, and what the law requires |
| 11 | [Game data sources](docs/11-game-data-sources.md) | Where every game comes from: Wikidata, IGDB, Steam, RAWG compared |

### Still to decide together

| Decision | Recommendation | Where |
|----------|----------------|-------|
| Name | "memcard" is a working name; domain and trademark not confirmed | [09](docs/09-brand-design.md#name) |
| Hosting | Managed (Vercel + Neon) to start, portable to a VPS later | [04](docs/04-infrastructure-devops.md) |
| Who owns what | One of us leads product/frontend, the other data/backend | [06](docs/06-tasks.md#splitting-the-work) |
| Legal owner | Who holds domain, accounts and IP before launch | [10](docs/10-risks-legal.md#between-the-two-of-us) |

## How we work

- `main` is always deployable. Work happens on short branches and merges through pull requests
  reviewed by the other person. CI runs lint, types, tests, a build, browser tests, an accessibility audit and speed budgets on
  every PR; a nightly run checks the live Steam sources and dependency security.
- Decisions that change the plan go into the relevant document in the same pull request.
- The banner is generated from [`design/banner.html`](design/banner.html).

<sub>Game names and cover art belong to their respective publishers and are used here only to
identify the games in a private prototype.</sub>

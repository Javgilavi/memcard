<p align="center">
  <img src="docs/assets/banner.webp" alt="memcard: Save what you played. A diary for the games you play." width="100%">
</p>

<p align="center">
  <strong>A diary for the games you play.</strong><br>
  Log every playthrough, keep notes while you play, rate in blocks, and see what your friends are playing.
</p>

<p align="center">
  <img alt="Status: early access" src="https://img.shields.io/badge/status-early%20access-cf3c22?style=flat-square">
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-1b1a17?style=flat-square">
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-17-1f7a74?style=flat-square">
  <img alt="Phone first" src="https://img.shields.io/badge/phone-first-e0a100?style=flat-square">
</p>

---

**memcard** is a social diary for video games, in the spirit of Letterboxd for films. The difference
that shapes everything: **games are played over weeks, not watched in an evening.** So memcard is
built around the *playthrough* (a "save") and the *sessions* inside it, not just a rating on a
finish date.

> [!NOTE]
> **Early access.** memcard works end to end and is used by real people, but it's young: features
> and design still change, and a few pieces are in progress (see [What's next](#whats-next)). Cover
> art belongs to each game's publisher.

## What you can do

**Your diary**
- **Save a play.** Finished, playing, paused or dropped; a rating in half-blocks (½ to 5); dates,
  platform, a replay flag, and a review with an optional spoiler warning.
- **Keep a play diary.** Add dated sessions to a save ("2h, finally beat Margit") and read your
  history back month by month.
- **"I'm playing now":** on a console, start the clock when you sit down and stop it when you get up.
  It becomes a session with its hours and your notes, and your friends see what you're at.
- **Queue what's next**, keep a wishlist, and when you can't decide, ask **"What should I play
  next?"**: the picker suggests from your queue.
- **Shelves:** your own lists of games, ranked or not, with a note on each; public, or for your eyes
  only.
- **Stats, badges and Wrapped:** your years, genres, platforms and ratings; milestone badges; and a
  yearly summary to share: on 1 January you hear that it's ready. Each month has a page too, with a
  calendar of what you played. The year, the month and anything you save make a tall picture for
  stories.
- **Rate your games in a row:** the ones you've played and never rated, a tap each, longest played
  first.
- **Your games by rating:** a tier list that makes itself, with a picture to share.
- **Taste match:** how close your ratings are to someone else's, what you both love, what you don't agree
  on and what to play next. Your own link lets a friend find out in a minute.
- **Series:** all of The Legend of Zelda in order, what's next, and how many you've played.
- **Studios:** everything a developer or publisher has out, and how many of those games you've played;
  shelves by other players tell you too.
- **A goal for the year:** say how many games you want to finish, and a memory card fills with
  their covers as you do.
- **A wishlist that waits for you:** hear when a game you wanted is out, on your phone too, with
  dates checked on Steam every day, and when it's cheaper there, with your country's prices.
- **A release calendar:** what's coming out, day by day, and what came out in any month since 1971.

**Bring your games with you**
- **Steam:** make your account with Steam, or connect it, and every game you've played arrives with
  its hours. After that, each sync (every hour, or *Sync now*) turns new playtime into dated diary
  sessions. Your wishlist there can come too, and keep coming.
- **League of Legends:** connect a Riot ID and your matches become daily sessions ("3 matches ·
  2 wins · Jinx, Ahri").
- **CSV import** from other trackers (Backloggd, spreadsheets…): a preview, close-match checks, and
  a search to pick the right game by hand for any it couldn't match.
- **Imports never overwrite what you chose:** your statuses, ratings and reviews stay yours.
- Epic, PlayStation and Xbox have no API for this, so they aren't supported
  ([why](docs/10-risks-legal.md)).

**Every game**
- **About 175,000 games, past and announced.** They come from Wikidata, refreshed weekly, with
  covers, summaries and labels from Steam, and 169 hand-curated games on top.
- **Browse** by genre, platform or label. Each game page shows labels (perspective, players,
  style, setting, content, ESRB/PEGI, Game of the Year awards) and links to every store.

**Together**
- **Follow friends** and see what they finish and what they thought, in your home feed. With Steam connected,
  a tap finds the Steam friends who are here and looked for theirs too.
- **Play together**: pick a few friends and see the games you all have and can play with each other.
- **Recommend a game** to people who follow you, and hear when they've played it.
- **Say who you played with**: they hear about it and can have it in their diary with a tap.
- **Start in a minute**: tap the games you've played, rate them, and get suggestions.
- **Find other players' shelves:** the most liked, the latest, by people you follow, or with a
  certain game.
- **Like and comment on reviews and shelves**, with **notifications** on your phone or computer if you
  want them, and an optional **weekly email**.
- **Community:** discussions about each game (debates, questions, guides), with accepted answers
  and spoiler covers.
- **Daily games:** guess the game from a word, written clues or a hidden cover, and climb the
  monthly board.
- **Share** any game, review, shelf or profile, with its own preview card.

**Safe and yours**
- **Report** anything people write, and hear what was decided; moderators act, writers are told why
  and can appeal. Accounts that keep breaking the rules can be suspended.
- **Block** players: neither of you sees the other's activity.
- **Limits** on how much one account can write in an hour; new email accounts verify their
  address before posting publicly.
- **Your data:** download all of it as JSON, or delete your account for good.

It's designed phone-first, installs to the home screen, has light and dark themes that follow
your system, and uses small animations that switch off if your system asks for reduced motion.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/assets/screens/home.webp" alt="Home: now playing and the friends feed"><br><sub><b>Home</b>: what you're playing and what friends finished</sub></td>
    <td width="50%"><img src="docs/assets/screens/browse.webp" alt="Browse: genre filters and framed game cards"><br><sub><b>Browse</b>: cards coloured by genre, foil for Game of the Year</sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screens/game.webp" alt="Hades game page with ratings, status and Save a play"><br><sub><b>Game page</b>: ratings, one-tap status, "Save a play"</sub></td>
    <td><img src="docs/assets/screens/game-dark.webp" alt="Celeste game page in the dark theme"><br><sub><b>Dark theme</b>: follows your system</sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screens/review.webp" alt="A review with a like and a comment"><br><sub><b>Reviews</b>: likes and comments</sub></td>
    <td><img src="docs/assets/screens/shelf.webp" alt="A ranked shelf of roguelikes"><br><sub><b>Shelves</b>: your own lists, ranked or not</sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screens/profile.webp" alt="Profile with counts, tabs and badges"><br><sub><b>Profile</b>: counts, slots, badges, shelves, Wrapped</sub></td>
    <td><img src="docs/assets/screens/daily.webp" alt="Daily game: guess from written clues"><br><sub><b>Daily games</b>: one shared puzzle a day</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/assets/screens/phone.webp" alt="Game page on a phone" width="60%"></td>
    <td align="center"><img src="docs/assets/screens/phone-profile.webp" alt="Profile on a phone" width="60%"></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><sub><b>On a phone</b>: bottom tab bar, thumb-friendly, installable</sub></td>
  </tr>
</table>

## Run it on your computer

It takes about ten minutes the first time, on a Mac, Linux, or Windows with WSL.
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
git clone https://github.com/Javgilavi/memcard.git
cd memcard
nvm use                    # switches to Node 22 (reads .nvmrc)
pnpm install               # downloads the libraries (a few minutes the first time)
cp .env.example .env       # your local settings file
```

Open `.env` and replace `change-me` after `BETTER_AUTH_SECRET=` with a random value:

```bash
openssl rand -base64 32
```

Everything else in `.env` is optional and explained in the file. For example:
- a Steam Web API key ([steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey)) to
  connect Steam libraries;
- a Riot key ([developer.riotgames.com](https://developer.riotgames.com)) for League of Legends;
- a Brevo key to send emails.

Without one, emails are switched off; for development, `EMAIL_OUTBOX_DIR` writes them to a
folder instead of sending them.

Then create the database and load the games:

```bash
pnpm bootstrap             # starts Postgres in Docker, creates the tables, imports 169 curated games
pnpm catalogue:discover    # optional: ~700 popular games from Steam's charts (about 15 seconds)
pnpm catalogue:wikidata    # optional: every known video game, ~175,000 (about 3 minutes)
pnpm catalogue:series      # then: which of them belong to a series (seconds)
pnpm catalogue:covers      # and: cover art and labels from Steam (~20 minutes for all; --limit 5000 to try)
```

### 3. Start it

```bash
pnpm dev                   # http://localhost:3000, reloads as you edit
pnpm preview               # or: a production build, much faster to click around
```

Stop it with `Ctrl + C`. Next time, start Docker, then `pnpm dev` is all you need.

<details>
<summary><b>Something went wrong?</b></summary>

| Problem | Fix |
|---------|-----|
| `No package.json found` | You're in the wrong folder. `cd memcard` first. |
| `node -v` shows 18 or older | Run `nvm use` in the project folder (or open a new terminal after installing nvm). |
| `pnpm: command not found` | `npm install -g pnpm@10` (after `nvm use`). |
| Database connection errors | Docker isn't running, or run `pnpm db:up`. |
| Port 3000 already in use | Stop the other app, or run `pnpm --filter @memcard/web dev --port 3001`. |
| Want a clean slate | `pnpm db:down`, then `docker volume rm memcard_pgdata`, then `pnpm bootstrap`. **Deletes your local data.** |

</details>

## Put it online

- **Today:** Vercel's free Hobby plan with a free Neon database. The step-by-step guide, including
  the scheduled jobs and email, is [docs/deploy.md](docs/deploy.md).
- **Your own domain** (about $10 a year), **other hosts**, and **what changes when more people
  deploy or the site makes money** are covered in
  [docs/hosting-options.md](docs/hosting-options.md): Vercel Pro, a small VPS with Coolify,
  Railway, Render, Fly.io and Cloudflare, with prices.

## Where things are

| | |
|---|---|
| [**CONTRIBUTING.md**](CONTRIBUTING.md) | How the code is organised, the rules we keep, how to add a feature end to end |
| [**docs/06-tasks.md**](docs/06-tasks.md) | What's done and what's next |
| [**docs/**](docs/) | The plan: viability, requirements, architecture, roadmap, brand, risks, data sources |
| [**packages/catalogue/seed/**](packages/catalogue/seed/) | The curated games and how to add one |

<details>
<summary><b>Developer commands and code map</b></summary>

| Command | What it does |
|---------|--------------|
| `pnpm dev` | Web app on :3000 plus the background worker, reloading on changes |
| `pnpm preview` | Production build, then start it |
| `pnpm lint` / `pnpm format` | Check / fix code style (Biome). CI fails on lint. |
| `pnpm typecheck` | TypeScript across all packages |
| `pnpm test` | Unit and database tests, against a real test database |
| `pnpm build` then `pnpm e2e` | Browser tests on phone and desktop sizes, with accessibility audits and speed budgets |
| `pnpm db:generate` | A new migration after editing `packages/db/src/schema.ts` |
| `pnpm db:migrate` / `pnpm db:seed` | Apply migrations / reload the curated games |
| `pnpm db:size` / `pnpm db:compact` | The database's size and largest tables / give back the space dead rows hold |
| `pnpm catalogue:discover` | Popular games from Steam's charts (no key; nightly in the worker) |
| `pnpm catalogue:wikidata` | Every video game in Wikidata, ~175,000 (no key; weekly in the worker) |
| `pnpm catalogue:series` | Which games belong to a series, from Wikidata (no key; weekly in the worker) |
| `pnpm catalogue:covers` | Cover art, summaries and labels from Steam for games without them (`--limit N`) |
| `pnpm catalogue:releases` | When the games to come are out, from Steam (no key; daily in the worker) |
| `pnpm catalogue:sales ES` | Whether Steam still says what's on sale in a country the way we read it (no key; stores nothing) |
| `pnpm catalogue:import` | Import from IGDB when `TWITCH_CLIENT_ID`/`SECRET` are set, else the seed |

| Path | What lives there |
|------|------------------|
| `apps/web` | Next.js site: pages (`src/app`), components, server actions, `/api/v1`, auth, uploads |
| `apps/worker` | Scheduled jobs (pg-boss): Steam and League syncs, catalogue refreshes |
| `packages/core` | All business rules. Apps call these; nothing else touches the database. |
| `packages/db` | Drizzle schema, migrations, test helpers |
| `packages/catalogue` | Game data sources (Wikidata, Steam, IGDB, the seed), store links, the importer |
| `packages/integrations` | Steam, Riot and email, each tested with a fake `fetch` |

</details>

## What's next

The roadmap is on the site (footer → Roadmap) and in [docs/06-tasks.md](docs/06-tasks.md). Next
up: invite codes for a bigger launch, terms and privacy pages, and a confirmed name and domain.

<details>
<summary><b>The research behind it, in two minutes</b></summary>

1. **The idea already exists.** "Letterboxd for video games" is a crowded category: Backloggd,
   GG, Grouvee, Infinite Backlog, HowLongToBeat and others. See
   [01: Viability](docs/01-viability.md).
2. **It's still worth building, with a sharp angle.** None of them treat a game as something you
   play over *weeks*, and the leader has no native app or public API.
3. **It's cheap to run:** free today, around €5–10 a month on a small server later
   ([hosting options](docs/hosting-options.md)). The real cost is our time.
4. **It won't make real money for a long time.** Realistic conversion is well under 1% of users.
5. **The biggest risk isn't technical:** getting people to switch, and depending on outside game
   data. Wikidata (public domain) keeps the catalogue ours.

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
| 11 | [Game data sources](docs/11-game-data-sources.md) | Where every game comes from |
| 12 | [Daily games](docs/12-daily-games.md) | The daily puzzles |
| 13 | [Community](docs/13-community.md) | Discussions and moderation |

</details>

## How we work

- `main` is always deployable. Work happens on short branches and merges through pull requests.
- CI runs lint, types, tests, a build, browser tests on phone and desktop, an accessibility audit
  and speed budgets on every PR. A nightly run checks the live Steam sources and dependency
  security.
- Decisions that change the plan go into the relevant document in the same pull request.
- The banner is generated from [`design/banner.html`](design/banner.html), and the logo is
  described in [docs/09](docs/09-brand-design.md#logo).

<sub>Game names and cover art belong to their respective publishers and are used to identify the
games.</sub>

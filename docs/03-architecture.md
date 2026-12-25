# 03 – Architecture

## Principles

1. **Boring technology.** Two people, part-time. One language (TypeScript), one database (PostgreSQL), one deployable app until something forces a split.
2. **One core, many front doors.** All business logic lives in a single package. The website, the public API, the future mobile app and the MCP server are thin layers that call it. This is what makes adding features on top cheap later.
3. **We never depend on a third party at request time.** Game data is copied into our database; pages are served from our own data.
4. **Portable.** Nothing that ties us to one hosting vendor. A Docker image and a Postgres connection string are the only requirements.

## Overview

```mermaid
flowchart TB
    subgraph Clients
        W[Web / PWA]
        M[Mobile app<br/>later]
        A[AI assistants<br/>via MCP, later]
        T[Third-party apps<br/>later]
    end

    subgraph App["Application (one deployable)"]
        UI[Next.js pages<br/>server-rendered]
        API[REST API /api/v1]
        MCP[MCP server]
        CORE[Core package<br/>all business rules]
    end

    subgraph Data
        PG[(PostgreSQL)]
        OBJ[(Object storage<br/>avatars, share images)]
    end

    subgraph Jobs["Background worker"]
        SYNC[Catalogue sync]
        IMP[Imports]
        MAIL[Email, notifications]
    end

    subgraph External
        IGDB[IGDB]
        STEAM[Steam Web API]
        PAY[Payments provider<br/>later]
        LLM[LLM provider<br/>later]
    end

    W --> UI
    M --> API
    T --> API
    A --> MCP
    UI --> CORE
    API --> CORE
    MCP --> CORE
    CORE --> PG
    CORE --> OBJ
    Jobs --> PG
    SYNC --> IGDB
    IMP --> STEAM
    PAY -. webhooks .-> API
    CORE -. later .-> LLM
```

## Stack

| Layer | Choice | Why | Alternative if we disagree |
|-------|--------|-----|----------------------------|
| Language | TypeScript everywhere | One language across web, API, jobs, mobile | — |
| Web framework | Next.js (App Router), React | Server rendering for SEO, largest ecosystem, easy hiring/help | SvelteKit, Remix |
| Styling | Tailwind CSS with our own design tokens | Fast, and tokens keep the brand consistent | CSS Modules |
| UI primitives | Radix / shadcn-style components, restyled | Accessible behaviour for free; look is ours | Build from scratch |
| Database | PostgreSQL 16+ | Relational data, full-text search, `pg_trgm`, `pgvector` all in one | — |
| ORM / migrations | Drizzle | Typed SQL, plain migrations, light | Prisma |
| Auth | Better Auth (self-hosted library) | Users live in our database; email + OAuth; no per-user fees | Auth.js, Clerk (paid at scale) |
| Validation | Zod | Same schemas validate forms, API and MCP tools | Valibot |
| Background jobs | pg-boss (queue inside Postgres) | No extra service to run | Inngest, BullMQ + Redis |
| Search | Postgres `pg_trgm` + full-text at first | Good to ~300K games; no extra service | Meilisearch or Typesense when it gets slow |
| File storage | S3-compatible (Cloudflare R2) | No egress fees | Backblaze B2, S3 |
| Email | Resend or Postmark | Transactional only | Amazon SES |
| Errors / analytics | Sentry, Plausible or PostHog | Privacy-friendly analytics avoids a cookie banner | Self-hosted Umami |
| Monorepo | pnpm workspaces + Turborepo | Shares the core package between apps | Single app until mobile arrives |

## Repository layout

```
memcard/
├── apps/
│   ├── web/            Next.js: pages, REST routes, MCP endpoint
│   ├── worker/         Background jobs (sync, imports, email)
│   └── mobile/         Expo app (later)
├── packages/
│   ├── core/           Business rules: saves, reviews, feed, shelves, permissions
│   ├── db/             Drizzle schema, migrations, seed
│   ├── catalogue/      Game data providers (IGDB adapter, sync logic)
│   ├── ui/             Design tokens and shared components
│   └── config/         Shared lint, TypeScript and Tailwind config
├── docs/
└── design/
```

**Status in v0.1:** `packages/ui` does not exist yet; design tokens live in `apps/web/src/app/globals.css` and components in `apps/web/src/components`. It gets extracted when the mobile app needs to share them. `packages/catalogue` also ships a hand-curated seed catalogue (`seed/games.json`, 168 games with Steam links) so the app runs without IGDB credentials.

**The rule that matters:** `apps/*` never talk to the database directly. They call functions in `packages/core` such as `logSave(user, input)` or `getFeed(user, cursor)`. Permissions, validation and side effects live there, once.

## Data model

```mermaid
erDiagram
    USER ||--o{ SAVE : logs
    USER ||--o{ LIBRARY_ENTRY : has
    USER ||--o{ SHELF : creates
    USER ||--o{ FOLLOW : follows
    GAME ||--o{ SAVE : "is played in"
    GAME ||--o{ LIBRARY_ENTRY : "tracked by"
    GAME }o--o{ PLATFORM : "released on"
    GAME }o--o{ GENRE : "tagged"
    SAVE ||--o{ SESSION : contains
    SAVE ||--o| REVIEW : "may have"
    SHELF ||--o{ SHELF_ITEM : contains
    GAME ||--o{ SHELF_ITEM : "appears in"
    USER ||--o{ ACTIVITY : generates
    USER ||--o{ LIKE : gives
    USER ||--o{ COMMENT : writes
```

| Table | Key fields | Notes |
|-------|-----------|-------|
| `users` | id, handle, email, display_name, avatar, bio, is_private, role | Handle is unique and case-insensitive |
| `games` | id, provider, provider_id, slug, title, cover_url, first_released, summary, parent_game_id, kind | `kind`: main game, DLC, remake, etc. Our own `id`, never the provider's, is used in URLs and foreign keys |
| `platforms`, `genres`, `companies` + join tables | | Mirrored from the provider |
| `library_entries` | user_id, game_id, status, owned_on | One row per user per game: the *current* status |
| `saves` | id, user_id, game_id, platform_id, started_on, finished_on, rating, is_replay, hours | One row per playthrough; rating stored as integer 1–10 (half blocks) |
| `sessions` | save_id, played_on, minutes, note | The play diary |
| `reviews` | save_id, body, has_spoilers, like_count | Counts are denormalised and updated in the same transaction |
| `shelves`, `shelf_items` | shelf: title, description, is_ranked, visibility · item: position, note | |
| `follows` | follower_id, followed_id, status | `status` supports private accounts |
| `likes`, `comments` | user_id, target_type, target_id | Polymorphic over reviews and shelves |
| `activities` | actor_id, verb, object_type, object_id, created_at | Source of the feed; indexed on (actor_id, created_at) |
| `content_reports`, `user_blocks` | report: reporter, kind, the reported review/shelf/profile, reason, details, snapshot · block: blocker_id, blocked_id | Moderation; see "Reports and blocking" below |
| `moderation_notices`, `user_suspensions` | notice: user, subject, what it's about, reason, note, who decided, appeal, answer, undone_at · suspension: user, reason, note, until, ended_at | What moderators decided about a player; see "Decisions, suspensions and appeals" below |
| `report_answers` | user (who reported), author, subject, title, path, outcome (`hidden`, `locked`, `kept`, `restored`), notice_id | What moderators decided about something a player reported; see "Reports and blocking" below |
| `game_stats` | game_id, rating_avg, rating_count, histogram, save_count | Recomputed by a job, not on every page view |
| `external_accounts`, `import_jobs` | | Steam link and import progress |
| `subscriptions`, `entitlements` | | Added with the paid tier — see [07](07-monetization.md) |

### Decisions worth explaining

- **Status and playthrough are separate.** `library_entries` holds "I am playing this"; `saves` holds each playthrough with dates and a rating. This is what allows replays and the diary, and it is awkward to retrofit later.
- **The feed is computed on read.** "Activities by people I follow, newest first" is one indexed query. It is simple and fast enough until a user follows thousands of accounts. We switch to pre-computed feeds only if measurements say so.
- **Counters are denormalised.** Like counts and rating averages are stored, not counted per request.

### Added in v0.1

| Area | Where | Notes |
|------|-------|-------|
| Store links | `game_links` table, `core/stores.ts` | Only exact, verified pages are stored (Steam for the seed; IGDB's website list, classified by host, for imports). Epic, PlayStation, Xbox and Nintendo *searches* are derived at render time from the game's platforms and clearly labelled as searches. |
| Follows and feed | `follows` table, `core/follows.ts`, `core/feed.ts` | The feed is "recent saves by people I follow" — one indexed query, no activities table yet. |
| Likes and inbox | `review_likes`, `list_likes` and `notifications` tables, `core/likes.ts`, `core/notifications.ts`; `web/app/notifications`, the header bell | One like per person per review or shelf (not your own). Likes and new followers notify once: liking again or following twice adds nothing, and undoing removes the notification while it's unread. The inbox merges community replies in (leaving out what moderators hid) and marks read everything up to the newest notification it showed (found by id, so the cut-off is the database's own timestamp). Removing a review or shelf removes its likes and their notifications. Previews (no migrations) hide both and follow without notifying, like Daily and Community. |
| Avatars | `users.image`, `core/avatars.ts`, `web/lib/media.ts` | Either `preset:<id>` (12 built-in pixel sprites) or an uploaded picture. Uploads are re-encoded to 256×256 WebP (strips metadata) and stored through a `MediaStore` interface: local disk now (`MEDIA_DIR`), Cloudflare R2 later without touching pages. Core only accepts those two forms. |
| Browse | `core/browse.ts`, `/games`, `/api/v1/games` | Offset-paged, filterable by genre and platform. The first page renders on the server; later pages load from the API as you scroll. |
| Front page | `core/home.ts`, `web/app/page.tsx`, `web/lib/catalogue-cache.ts` | "Popular this week" counts the people (not saves) who logged a game in the last seven days. Imports and the bare saves a Steam sync makes for games already owned don't count, and nor do games Browse hides. A quiet week (fewer than six games, or one player) is topped up with all-time popularity and titled "Popular on memcard". Visitors also get the newest written reviews (spoilers masked; imported and blank ones left out), recent non-empty shelves (one per player; hidden on previews) and a sign-up pitch. Visitor sections and the game rows are cached 5 minutes. Signed-in players read reviews fresh, so their own shows at once. The weekly query scans `saves` by `created_at`, which has no index yet; it runs at most once per cache refill. |
| Stats | `core/stats.ts` → `getUserStats` | Aggregated on read from saves and sessions. |
| Labels | `tags` + `game_tags` tables, `catalogue/src/tags.ts`, `core/browse.ts` | A fixed vocabulary of ~85 labels in eight categories (perspective, players, style, setting, look, content, age rating, award). Seed labels were derived from Steam user tags, player modes and official ESRB/PEGI data; IGDB perspectives/modes/themes map onto the same vocabulary. Browse filters by label. |
| Automatic discovery | `catalogue/src/steam/*`, worker job `catalogue-discover` (03:00 UTC) | Finds games without curation: Steam's most-played chart, store front-page lists and SteamSpy's catalogue (sorted by owners), then one batch call to Steam's store API per 100 games for details, art, tags, player modes and ESRB/PEGI. Quality rules: real games only, released, with art, ≥200 reviews and ≥70% positive unless on a Steam-wide chart; adult-only content excluded. Imports never duplicate: games are matched by exact store page, then by title + release year, and sources have a trust order (curated seed > IGDB > Steam), so discovery never overwrites curated details. |
| Genre colours | `games.primary_genre_id`, `core/genres.ts` | The first genre listed is the main one; it picks the card frame colour. Award winners (the single label `goty`, "Game of the Year") get the foil frame instead, everywhere a card or thumbnail appears, including search suggestions. |
| Connected accounts | `connected_accounts`, `playtime_snapshots`, `play_sessions.source`; `packages/integrations`; `core/playtime.ts`; `web/app/api/cron/accounts` (least recently synced first, no new account after 40 s) or the worker job `accounts-sync` | **Steam:** "Link account" (Steam's "Sign in through Steam", OpenID 2.0, verified back with Steam; a one-time state cookie ties the reply to the browser) gives the SteamID64 — no password, no token. `IPlayerService/GetOwnedGames` gives total minutes per game, never sessions, so `applyPlaytime` works them out: the first reading is a baseline (each played game gets an imported save and a status, its hours go to stats, nothing to the diary), and whatever a total grew by since the last reading was just played. Readings up to 3 h apart give a session with hours (`started_at`/`ended_at`; play that follows on within 45 min extends it); longer gaps give only the day. Days are in the player's time zone (`connected_accounts.time_zone`, sent by their browser). Steam tells the last-played time only to the account's own key, so it's a refinement, not a requirement. The account row is locked while totals are compared, and a snapshot never goes down, so parallel or late answers can't count twice. The hours are only ever sent to their player (`sessionColumns`); others get the day and minutes. **When:** hourly from Vercel (`accounts-sync` in `vercel.json`'s `schedules`; `CRON_SECRET` bearer, checked in `web/lib/scheduler.ts`) and when the player opens Home, their profile or their sessions (`refreshAccountsAfter`, at most every 15 min). `claimStaleAccounts` hands each account to one of them. Games we don't know are imported through the Steam discovery provider. Private profiles: Steam only shares them with the owner's own Web API key, which the user can paste; it's stored AES-256-GCM encrypted with a key derived from `BETTER_AUTH_SECRET`. **Riot:** Riot ID → PUUID (account-v1), then match-v5 for League of Legends, grouped into one session per day with matches, wins and champions (read from two days back; the first, partial day is left out, since a day is replaced whole). Imports never overwrite a status the user chose (except resuming a queued/paused game), never touch ratings or reviews, and re-syncs are idempotent (`play_sessions.external_key`). **Epic:** no official API for libraries or playtime; unofficial ones break its terms, so it's explained, not built. Steam reviews have no read API either. |
| Motion | `web/components/ui/transitions.tsx`, `globals.css` | React `<ViewTransition>`: a page fade, a calm fade for tab-type navigations (tagged with `transitionTypes={["tab"]}`), one indicator that glides between header/phone tabs on click, a loading line in the header only for slow pages, and a card that morphs from where it was clicked (named on click) into the game page's framed cover: both ends name the whole frame, not just the art, so frame and picture move as one. Grids that change in place stay mounted with stable keys — remounting them makes every shared cover "fly". No `loading.tsx` on those routes, because a Suspense fallback would stop the morph pairing. All motion is off under `prefers-reduced-motion`. Card subqueries reference the outer game as `"games"."id"` explicitly: a bare `${games.id}` renders unqualified in join-less queries and binds to the subquery's own table. |
| Password reset | `integrations/src/email.ts`, `web/lib/email.ts`, `web/lib/auth.ts`, `web/app/forgot-password`, `web/app/reset-password` | Better Auth makes the token (single use, one hour) and checks it; we send the email through Brevo or Resend (plain HTTPS, chosen by which key is set) or, in development and e2e, write it to `EMAIL_OUTBOX_DIR`. Without a provider the pages 404 and sign-in hides the link. Forms are server actions so they work before JavaScript loads. The email goes out after the response (`after()`) and a failed send is only logged, so neither timing nor errors reveal which addresses have accounts. Each account gets at most three reset emails an hour, and the site at most 250 a day, under Brevo's free 300 (`core/password-reset.ts`). The limits count emails actually sent (a `reset-email-sent:` row per email, reserved before sending so races only ever send fewer), so requests that send nothing can't use them up, and a link that isn't emailed is deleted. The forms call Better Auth directly, which skips its per-IP limiter (see Write limits for the per-IP trade-off). A new password ends the account's other links and deletes every session; because of the 5-minute session cookie cache, a stolen session can last up to 5 more minutes. The outbox is ignored on Vercel and whenever a provider key is set. `/reset-password` is served with `Referrer-Policy: no-referrer`. Later: store tokens hashed, and set Better Auth's trusted IP header if we leave Vercel. |
| Installable app | `web/app/manifest.ts`, `web/app/icon.svg`, `web/app/apple-icon.png`, `web/public/icons/`, `web/public/sw.js`, `web/app/offline/route.ts` | The manifest and icons make "Add to Home Screen" open full screen with the card icon; `web/scripts/render-app-icons.mjs` re-renders the PNGs from `icon.svg`. The service worker is registered in production only and handles nothing but failed GET page loads, answering with `/offline`, the only thing it caches. Bump `VERSION` in `sw.js` to replace the stored page; `/offline` must stay self-contained (inline styles, no scripts or stylesheets to fetch). |
| Search and sharing | `core/sitemap.ts`, `web/app/robots.ts`, `web/app/sitemap-index.xml`, `web/app/sitemaps/[part]`, `web/lib/share-card.tsx`, each page's `opengraph-image.tsx`, `web/components/seo/json-ld.tsx`, `web/components/ui/share-button.tsx` | Sitemaps are plain route handlers built on request and cached by the CDN for a day, so the build never needs the database: part 0 lists main pages (with the changelog and roadmap), profiles with saves, written reviews and shelves with games; part 1 lists games with art, the 5,000 best known and every one somebody has logged. The rest of the catalogue is little more than what Steam and Wikipedia already say, so we don't ask search engines to read all of it; they still find those pages through Browse and links. robots.txt keeps search and AI crawlers off the share images (`opengraph-image`, about 110 ms of CPU each, against about 16 ms for a game page) and lets link-preview apps fetch them. **For AI assistants:** `lib/crawlers.ts` sorts bots into training and SEO crawlers (robots.txt `Disallow: /`, and a 403 from `proxy.ts` before anything renders) and assistants (search indexers and agents fetching a page for a person, welcome). Each game has light versions built from `core/agents.ts` (`describeGameForAgents`): `/games/<slug>.md` and `.json` (rewrites to `games/[slug]/md` and `json`), also served to `Accept: text/markdown` on the page address, linked from the page as `rel="alternate"`, cached a day at the CDN and `noindex`; about 5 ms of CPU and 1.5 KB against 13 ms and 111 KB for the page. `/llms.txt` explains them. **MCP:** `/mcp` (`app/mcp`, `lib/mcp-server.ts`, `@modelcontextprotocol/server` v2, stateless, JSON answers, Origin-checked) serves read-only tools to any assistant; `/mcp/me` adds the player's diary, library, `log_play` and `set_game_status` for an assistant they connected. **Assistant sign-in:** Better Auth's `@better-auth/oauth-provider` with the `jwt` plugin (`lib/auth.ts`, `lib/assistants.ts`; tables `auth_jwks` and `oauth_*`): open dynamic client registration with PKCE, as MCP clients need; sign-in on `/sign-in` (the form follows Better Auth's redirect, and the switch to sign-up keeps the signed request), consent on `/connect`; scopes `diary:read` and `diary:write` (none gives the email). Access tokens are JWTs for the resource `/mcp/me` only, an hour long; `lib/assistant-tokens.ts` checks signature, audience and expiry, and that the player's consent still exists, so disconnecting in Settings → Connected assistants (`core/connected-apps.ts`) cuts the assistant off at once. Discovery: `/.well-known/oauth-protected-resource/mcp/me` (RFC 9728, also in the 401 challenge), and `/.well-known/oauth-authorization-server` and `openid-configuration` at the root and under `/api/auth`. Game, review and profile pages set canonical addresses and descriptions, and carry schema.org `VideoGame` / `Review` data (ratings on the five-block scale). Share cards are rendered with `next/og` from fonts in `web/assets/fonts` (OFL) and covers converted to PNG with sharp; `next.config.ts` traces fonts and bundled covers into those routes. A card that fails to draw (next/og downloads emoji and extra fonts on the fly) is drawn again with only the glyphs we ship. Limits to revisit as we grow: part 0 lists at most 20,000 profiles, 20,000 reviews and 20,000 shelves; Google shows rating stars for reviews, but not for games, since its software results need a price we don't have. |
| Import | `core/import-file.ts` (pure: CSV with quotes and multi-line cells, separator found outside quotes, UTF-8/UTF-16/Windows-1252, columns by header name, ratings out of 5/10/100 with the guess shown and changeable, negation-aware statuses, yes/no Completed columns, unambiguous dates, real line numbers), `core/imports.ts` → `matchImportRows`, `importRows`, `ownedGameIds`; `web/app/settings/import` | A games list from another tracker or a spreadsheet. Titles match exactly by `memcard_title_key()` (an indexed SQL function folding case, ™/®/©, curly quotes, dashes and spaces, migration 0013), preferring the right year, then art, then popularity; then by trigram similarity ≥ 0.55 (threshold set for the query so the index prunes) for at most 200 titles, flagged as close matches; the rest are reported as not searched. Nothing is written until the player confirms the preview. A game they already have is left exactly as it is; played games get a save (`imported_at` set) with rating, dates and review, the rest a queue or wishlist entry. Imported saves stay out of followers' feeds, recent reviews and the Wrapped of the year they were imported (dated ones count in their own year). One import per player at a time (advisory lock); a fixed number of statements however long the list (2,000 rows, 2 MB). |
| Import resolver | `core/import-choices.ts` (pure, client entry `@memcard/core/import-choices`) → `importProgress`, `rowsToImport`, `leftOut`, `chooseGame` (not re-exported from the main entry); `core/imports.ts` → `getImportChoice`; `web/components/profile/import-flow.tsx` | In the import preview, every row matching didn't find (or only found a close match for) gets a labelled search combobox (the header search's, keyboard-driven) to pick the right game by hand, or Skip. The decisions and the counts (matched, picked by hand, skipped, still to pick) follow one set of pure rules shared by client and tests; the browser only sends game ids. Each picked id is checked server-side (`getImportChoice`: a real uuid, a game in the catalogue, and whether the player already has it, in which case it starts unticked), and `importRows` checks them again: ids no longer in the catalogue are counted as `unknown`, never written. Import rules are unchanged (never over a player's own saves or lists; the first row per game wins). The summary says how many were picked by hand, skipped or left as they were, with links to the diary and queue. |
| Your account and data | `core/account.ts` → `exportAccountData`, `hasPassword`, `secureLinkedAccount`, the password-check limit; `web/app/settings/export` (JSON download), `deleteAccountAction` in `settings/actions.ts`, Better Auth's `deleteUser` | Settings → Your account and data. The export is everything the player wrote or that was recorded about them, never secrets (password hash, tokens, the encrypted Steam key). Deleting asks for the handle and, for password accounts, the password (five checks an hour, each reserved before verifying so parallel requests can't exceed it); Google/Discord accounts need a session from the last day. Better Auth deletes the user row and every reference to users cascades (a core test fails if a new table doesn't), including discussions the player started, with others' replies (the warning says so). Afterwards: every picture they uploaded is removed from media storage, their games' stats are recomputed, and their reset links and password checks are deleted. Better Auth's HTTP route for it is closed. Other devices may look signed in for up to 5 minutes (the session cookie cache), but can't write anything. The same section changes the password (`changePasswordAction`): the current one is checked against the same five tries an hour, and every other session ends; Better Auth's open `/change-password` route is closed. |
| Write limits | `core/limits.ts` → `assertWithinLimit`, `HOURLY_LIMITS`; called at the top of core's write functions; `coreErrorMessage` in `web/lib/actions.ts` | Per-account hourly limits on writes, far above normal play: saves (and their reviews and sessions) 200, statuses 300, likes 300, follows 200, shelf edits 500, community follows/bookmarks/helpful 300, reports 30, blocks 60, profile changes 60, picture uploads 20, imports 20, verification emails 3. Deleting a save, session or shelf, taking a game off a shelf, reordering and unblocking aren't limited: cleaning up must always work, and the creating side already stops loops. Comments (30) and community posts (5 discussions, 30 replies) keep their own row-counted limits. Each account has one counter per action in `auth_verifications` (id `rate:<action>:<user>`, no new table), updated with one upsert per write: a fixed hour that starts at the first action, safe under parallel requests. A counter rather than counting rows, because likes, follows and blocks can be undone and edits leave no new row, so undo-redo loops would never show up. Hitting a limit is a `rate_limited` CoreError, which forms and buttons show as "That's a lot in one hour…" (`errors.rateLimited`). Counters go with a deleted account. **Sign-in and sign-up** keep Better Auth's per-IP limit (30 a minute per endpoint, off when `AUTH_RATE_LIMIT=off` for e2e). It is in memory: on Vercel each serverless instance counts on its own and starts from zero after a cold start, so it slows a single client but isn't a hard ceiling. A shared store (Better Auth's `database` storage needs its own table, or Redis/Upstash as secondary storage) is the fix if abuse shows up; the per-account limits above don't have this problem because they live in Postgres. |
| Email verification | `core/email-verification.ts` → `requireEmailVerification`, `needsEmailVerification`; `core/standing.ts` → `assertCanPostPublicly`; `web/lib/auth.ts` (`emailVerification`, the `user.create.after` hook), `web/lib/session.ts` → `getPendingVerification`, `web/components/layout/verify-email-banner.tsx`, `web/app/verify-email` | Only when an email provider is configured. A new email-and-password account gets a pending mark (`email-unverified:<user>` in `auth_verifications`) and an email with a link (Better Auth's signed token, 24 hours); following it sets `users.email_verified`, removes the mark and lands on `/verify-email`. It doesn't sign anyone in: someone who signed up with another person's address must not get that person signed in to an account they control. (If that person verifies it anyway, the address counts as verified and Better Auth links their next Google or Discord sign-in to it. When that happens `secureLinkedAccount` (`core/account.ts`, run from the `account.create.after` hook) removes the account's password and every session, so whoever set the password loses the account to the address's owner, who can set a new password with "Forgot your password?". A session cached in a cookie lasts up to 5 more minutes.) Until then the account can browse, log, rate and queue, but core refuses public text and pictures: reviews, session notes, comments, community posts, shelves (names, descriptions, notes), a new display name or bio, and uploaded pictures (`unverified` CoreError; preset pictures are fine). Imports go through without their reviews and say how many were held back. The save form says so instead of showing the review box, and a banner under the header names the address and offers "Resend email" (three emails an hour, the sign-up one included; Better Auth's open HTTP route for it is closed, so it only works signed in and for your own address). Google and Discord sign-ins, and every account from before this existed, have no mark and count as verified: the mark, not `email_verified` (false for all older accounts), decides. Without a provider no marks are written, the banner and page are hidden. If a provider is removed later, accounts already waiting stay limited until it's back. |
| Shelves (lists) | `lists` and `list_items` tables, `core/lists.ts`; `web/app/u/[handle]/(profile)/shelves` (a player's), `web/app/u/[handle]/shelves/[id]` (a shelf, its editor, its `opengraph-image.tsx`), `web/app/shelves` (everyone's: `browseShelves`), "Add to a shelf" and "On shelves" on game pages | A player's own lists of games; the interface calls them shelves (docs/09). Public like the diary, unless the owner marks one private (`lists.is_private`). Every query that shows a shelf to someone else goes through `shelfShown` (`core/safety.ts`: not private, not hidden by moderators), and texts that name a shelf (the export of a comment under it, a report) through `shelfNameFor`. A shelf's page ends with others by the same player (`listMoreLists`). Making one private keeps its likes and comments but shows them to nobody, not even in inboxes, and clears the shared copies and share pictures that show it (`web/lib/visitor-copies.ts`). `/shelves` sorts by likes or by last change, can keep to people the viewer follows, and searches names and game titles. Up to 100 shelves of 100 games each, each with a name, a description, notes per game and an optional ranking (shown as numbers). Positions run 1…n; every change locks the list row, so concurrent edits can't tangle them, and first closes any gap a game deleted from the catalogue left. The editor works without JavaScript: up/down buttons, and a catalogue search to add games. Games on a shelf are never pruned from the catalogue, and shelves are in the data export, the sitemap (when not empty) and their own share card. Previews (no migrations) hide them, like likes. |
| Notifications on phones and computers (web push) | `push_devices` and `server_keys` tables (migration 0027), `core/push.ts`; `integrations/web-push.ts` (the protocol), `integrations/push-keys.ts`; `web/lib/push.ts` (words), `web/app/settings/push-actions.ts`, `components/profile/push-settings.tsx`, `web/app/notifications/open`, `public/sw.js` | Off until a player turns them on, in each browser where they want them (a row in `push_devices`, up to ten). Anything that notifies a player calls `pushNewsAfter()`: once the answer is sent, `pushNews` finds the devices whose player has something unread that's newer than what they were last told, marks them as told (so two runs never tell the same thing) and sends it, in the inbox's own words; more than three at once go as one. A failed one is tried again by the next run, for a day (the hourly accounts job is one too); a browser that no longer listens is forgotten. Messages are sealed for the browser (RFC 8291) and signed with the site's own keys (VAPID), which are made on first use and kept sealed with `BETTER_AUTH_SECRET`, so there's nothing to set up. Addresses come from visitors' browsers, so only the push services browsers use are accepted. A cookie (`memcard-push`) says which device a browser is: signing out turns them off there, and so does someone else signing in; a new password turns them off everywhere else. Touching one goes through `/notifications/open`, which marks it read. Development and tests keep messages in `EMAIL_OUTBOX_DIR/push`. Previews hide it. |
| Weekly email | `email_digests` table (migration 0017), `core/digest.ts`, `summarizeUnread` in `core/notifications.ts`; `web/lib/digest.ts`, `web/app/api/cron/digest` (daily, `weekly-digest` in `vercel.json`'s `schedules`, `CRON_SECRET` bearer; it also emails moderators, see "Reports and blocking"), `web/app/unsubscribe/[token]`, `web/app/api/digest/unsubscribe/[token]`, Settings → Weekly email | Opt-in, off by default. Each run claims due subscribers with `for update skip locked` before sending, so overlapping or repeated runs email nobody twice; a player gets at most one a week, six days apart at least, covering what happened since the last one (at most a week). A daily cap per UTC day (`DIGEST_DAILY_LIMIT`, default 50, under Brevo's free 300 with resets' 250) is taken one send at a time under an advisory lock, so overlapping runs can't pass it together; reaching it, a failed send or the run's deadline stops the run and gives every unused claim back for the next one. Only verified addresses get it: a new account that hasn't followed its verification link is skipped. Content: unread notifications of the week by kind (what moderators hid left out, as in the inbox; what they decided is counted, without saying what) and the week's saves by people followed (no imports, nobody blocked, no hidden reviews); nothing to say, no email. Unsubscribe tokens are an HMAC of the user id with `BETTER_AUTH_SECRET`: the email's link opens a page whose button unsubscribes without sign-in (opening it changes nothing, since mail scanners open links; a second button turns it back on), and the `List-Unsubscribe` header's address takes mail apps' one-click POST. The setting is in the data export. Previews (no migration) hide it all. |
| Comments on reviews and shelves | `review_comments` (`save_id` or `list_id`, never both) and `review_comment_reports` tables, `core/comments.ts`; `web/components/comments` (section, form and actions) on `web/app/saves/[id]` and `web/app/u/[handle]/shelves/[id]`, the community moderation page | Anyone signed in can comment under a written review or a shelf (with a spoiler flag), up to 30 comments an hour between both. Whoever it belongs to is notified of each comment; when they answer, everyone who commented before is notified once. Writers edit their own; the writer, the owner of the review or shelf, or a moderator can delete. Reports (same reasons as the community) go to the moderation page, where hiding a comment closes all its reports and takes it out of the page, the counts and the inbox. Comments go with their review or shelf, are in the writer's data export, and review and shelf cards show their count. Previews (no migrations) hide them, like likes. |
| Reports and blocking | `content_reports`, `user_blocks`; `reviews.is_hidden`, `lists.is_hidden`; `report_answers` (migration 0026); `core/reasons.ts`, `core/reports.ts`, `core/blocks.ts`, `core/safety.ts`, `core/moderation-reminders.ts`; `web/components/ui/report-form.tsx` on everything people write, `web/app/notifications/reports/[id]`, Block on profiles, Settings → Blocked players, the community moderation page | Reviews, shelves and profiles are reported with the community's reasons; one open report per person per thing, with a copy of the text as reported. A report has a reason and what the reporter adds, required when it's illegal, and then moderators must tell the writer which law it breaks to hide it (`parseReport`, `parseNote`: the EU Digital Services Act asks for both). Moderators dismiss, or hide (a review leaves pages, feeds, counts, badges, Wrapped, sitemaps, the front page and the inbox, and stays hidden if its writer clears and rewrites it; a shelf is seen only by its owner, marked hidden) or reset a profile's name, bio and picture (an uploaded picture is deleted). Hiding anything, community posts and comments included, closes every open report about it and tells the writer what and why (next row). Everyone whose report closes gets an answer in their inbox (`tellReporters`), which comes back unread if the decision is taken back; it never names a shelf that is private by then, a spoiler title, or who decided, and the writer is never told who reported them. A report goes when what it's about is deleted. The daily scheduled run emails moderators what waits for them: when something arrived since the last email, or a week later if things still wait, once a day at most (`email_digests.reminded_at`). A block, either way, removes follows and notifications between the two, refuses follows, likes, comments and replies, and keeps each one's reviews, comments, replies, shelves and discussions out of the other's feed, game pages ("On shelves" and discussions), home page, profile discussions, thread lists (reply counts too) and threads; it's never shown to the blocked player. Previews skip it all: listings take `safety: false` (no condition) and game stats read `is_hidden` through `to_jsonb`, so saves still work without the migration. |
| Decisions, suspensions and appeals | `moderation_notices`, `user_suspensions` (migration 0024); `core/notices.ts`, `core/decisions.ts`, `core/suspensions.ts`, `core/standing.ts`; `web/app/notifications/[id]`, `web/app/community/moderation` (appeals, reports, suspended players) and its `players/[handle]` (a player's record), the banner in `web/components/layout/suspended-banner.tsx` | Every decision about a player is one notice in their inbox: what, why, a note in the moderators' own words if they wrote one, and never who decided. Its page says what it changes and takes one appeal while the decision has an effect (`inForce`, one SQL expression: the thing is still there and hidden, a reset profile's old name and bio are known, the suspension runs). A moderator, any but the player themself, keeps it or takes it back with an optional answer, and the same notice comes back unread. They can also take one back unasked. Taking back shows the thing again, returns the name and bio unless the player wrote new ones (the picture was deleted), or ends the suspension. A suspension lasts 1, 7 or 30 days or until lifted, one at a time: a new one replaces the last and answers its waiting appeal. A suspended player keeps the diary, private shelves, reading, export and deletion; `standing.ts` refuses the rest: public words and pictures (`assertCanPostPublicly`, which also asks for a verified email), and likes, follows, "helpful" marks and a new handle (`assertNotSuspended`). Editing a save sends its review along, so only changed words ask. The check reads a mark among Better Auth's tokens (`suspended:<user>`, expiring with the suspension) and not the table, because previews write saves to the production database before its migration. Moderators can't be suspended. The bell adds up what waits for moderators. |
| Changelog and roadmap | `web/content/updates.ts`, `web/app/changelog`, `web/app/roadmap`, `web/components/updates`, `web/components/layout/site-footer.tsx` | "What's new" and "What's coming" are public, indexable pages (in sitemap part 0) built from one typed file in the repo, not the database: entries are added in the same pull request as the feature. Their prose is content, like the seed catalogue, so it lives in that file rather than `en.json`; the page chrome goes through `t()`. Links starting `me:` point into the reader's own profile and are left out for visitors. A site footer links both. Signed-in players get a small "New" dot on the footer and Settings links until they open the changelog; which entry they last saw is kept in the browser's localStorage (read in try/catch, so blocked storage just means no dot), not the account. |
| Badges | `core/badges.ts` → `getBadgeCounts`, `evaluateBadges`, `BADGES`; `web/app/u/[handle]/badges`, the profile's Badges section | Milestones worked out from what a player logged, in two queries (the second walks their saves once, looking games up by key): nothing is stored, so badges follow the data (imports count; deleting saves can take one away). Fourteen badges (first save and review, Critic, 10/50/100 finished, genre explorer, award hunter, day one, time traveller, encore, marathon, loved, followed), each with a target and progress. A game counts as finished with a finish date or the Finished status, so a replay doesn't take it back; dates come from the save or its play sessions; release dates on 1 January (usually only a year) never count for day one. Earned ones show on the profile; the badges page lists them all. |
| Similar games and suggestions | `core/similar.ts` → `listKnownGames`, `compareWith`, `listSimilarGames`; `web/lib/catalogue-cache.ts` → `alikeFinder`; `core/suggestions.ts` → `listTaste`, `suggestGames`, `suggestInRows`, `gamesFriendsLove`; `hidden_suggestions` table (migration 0025); `web/lib/suggestions.ts`, `web/app/for-you`, "Picked for you" on the front page, the assistants' `suggest_games` | **Similar games** share labels and genres, weighted by how much each says (`WEIGHTS`: "deckbuilder" 3, "single-player" 0): the cosine of the two sets (with a little doubt, so that two games we only know a genre of don't look the same), a little more for the same developer, times how well known the game is. They are looked for among the 5,000 best-known games and compared in memory, a few milliseconds a game: in the database it means reading most of the catalogue each time. What those 5,000 are like is read once a day, kept packed (~270 KB) by the web app and in each server's memory for an hour. The front page waits for its row 1.5 s at most. **Picks** start from the player's taste: up to 12 games they pinned, rated high, finished, played for hours or queued, and 4 they disliked. Each brings its 60 most similar games; a pick scores its best reason plus a third of the others, minus likeness to disliked ones, ±10% that changes daily. Never a game they have in any edition, or one they answered "Not for me". The reason is always shown, and `/privacy` says how it works. |
| Play next | `core/picker.ts` → `pickNextGame`, `PICKER_MOODS`; `web/app/next` | "What should I play next?": one game at random from the player's queued and paused games, optionally in a mood. Moods are sets of the catalogue's own tags (and, for short sessions, genres), so they need no extra data. Two queries: how many fit, then the one at a random position. Rerolls carry the games already offered in the URL (at most 30). "Play it" moves the game to Playing. |
| What people share from a profile | `web/app/u/[handle]/(profile)` (the pages under the profile's header), `web/app/u/[handle]/shelves/[id]`, `web/app/u/[handle]/wrapped/[year]`, `web/components/profile/profile-bar.tsx` | A shelf and a year's Wrapped are what people send each other, so they stay outside `(profile)`: a line says whose they are and the page starts with what was shared, where on a phone the whole header would fill the first screen. Visitors get an invitation to make their own at the end. Share pictures must stay outside folders in brackets: Next adds a code to their address there, and the share button asks for `<page>/opengraph-image`. |
| Wrapped | `core/wrapped.ts` → `getYearInReview`, `listWrappedYears`; `web/app/u/[handle]/wrapped`, its `opengraph-image.tsx` | A player's year: games, finished, hours (sessions dated that year), reviews, average, main genre (each game once, by its primary genre), platform, best-rated, most hours, first save, games per month and a cover wall. A game is in a year if it was finished or started then, or played then (a session dated that year); an undated save counts in the year it was logged only with a rating or review, so a bare Steam import counts nowhere until played. Ratings count where the save is dated (or logged), so a replayed old favourite isn't the year's best. Public like the rest of the profile; years before 2000 or in the future are 404. It has its own share card, and Stats links to it. |
| Yearly goals | `core/goals.ts` → `setYearGoal`, `getGoalProgress`, `goalPace`, `listFinishedInYear`, `listUndatedFinishes`, `setFinishDate`, `listFollowedGoals`; `year_goals` table (migration 0028); `web/app/u/[handle]/goals/[year]`, `web/app/goals`, `web/components/goals` | "Finish 24 games in 2027": one number per player and year, set until the year ends (next year's from 1 December), counted from the diary each time rather than stored. A game counts with a finish date in the year, once, exactly like Wrapped's "finished" (both use `core/years.ts`). Being marked "Finished" doesn't count by itself, since people also mark old games; the ones marked during the year without a date, imports aside, are offered to their owner to date. Public like the diary, but only the owner sees how far behind they are. The page is a memory card with a slot per game (up to 60, a bar beyond), and a line with the bar shows on Home, the profile, Wrapped and the save that moved it. Home invites players to set one from 15 December to 31 January, until they do or close it (a cookie, like the daily banner). Previews skip it all (`social: false`). |

## Game catalogue

We do not build a game database. We mirror public ones. The full comparison of sources is in
[11](11-game-data-sources.md).

- **Sources, by trust:** the curated seed, IGDB (when Twitch keys exist), Steam (charts daily, plus
  art for everything else), and Wikidata for completeness: every known video game, ~175,000, CC0.
- **How:** `packages/catalogue` defines a `GameProvider` interface; each source is one
  implementation and `storeGames` merges them in batches (a fixed number of statements per page of
  500, so a full import takes ~3 minutes even remotely). Duplicates are matched by store page, then
  title + year; a more trusted source keeps its description; platforms accumulate.
- **Kept current:** the worker runs Wikidata weekly, Steam discovery daily and cover art daily. On a
  host without a worker, the `Catalogue` GitHub workflow does the same against the production
  database.
- **At request time:** never. Every page reads our Postgres copy. Browse shows only games with
  art. Search (`searchGames`) covers every game, art or not, since many console-only series
  (Zelda, Pokémon) have no Steam art. It matches the title folded by `memcard_search_text()` (case,
  accents, apostrophes and punctuation; migration 0018, mirrored by `normalizeSearchText` in core and
  kept in step by a test), through a trigram index on that expression. It is not a stored column:
  adding one rewrites the whole games table, which failed the production deploy of a small database
  plan. Every word of the query must appear, in any order (one- or two-letter words must start a
  word: "x" finds Final Fantasy X); exact title first, then main games, art, prefix, popularity.
  Only when that leaves the page short does a second query add titles close in spelling to the
  query or part of one ("holow knigt"), by closeness. ~2–150 ms at 175k games.
- **Our own IDs.** A mapping table from our game ID to each provider's ID, so a change of provider
  does not break user data or URLs.

## API

- REST, JSON, under `/api/v1`, described by an OpenAPI document generated from the same Zod schemas the app uses.
- Used by our own mobile app first, opened to third parties later with personal access tokens and then OAuth.
- Cursor pagination everywhere. Rate limited per token and per IP.
- The website itself uses server components and server actions that call `core` directly; it does not go through HTTP to talk to itself.

## Security baseline

- Sessions in HTTP-only, SameSite cookies; CSRF protection on mutations.
- Authorisation checked in `core`, not in the page or route.
- Rate limits on sign-in, sign-up, and every write.
- User text rendered as plain text or a small Markdown subset, sanitised; no raw HTML.
- Uploaded avatars re-encoded on the server and size-limited.
- Security headers on every response (`next.config.ts`): a content policy, no framing, no MIME sniffing. Scripts allow
  `'unsafe-inline'` because Next streams inline scripts; nonces would make every page dynamic.
- Steam's sign-in reply is refused if any `openid.*` field repeats, if its signature doesn't cover who signed in, or if it's for
  another one-time state: what we read must be what Steam confirms.
- A new password ends sessions **and** disconnects AI assistants, whose tokens don't depend on a session.
- Sync errors shown to players come from `IntegrationError` only; anything else is logged (database errors carry values).
- Addresses are untrusted: pages read `searchParams` through `firstValues()` and API routes through `queryValue()` (a repeated
  parameter arrives as an array, and Postgres refuses null bytes), `proxy.ts` answers 400 to paths with null bytes or broken
  escapes, and `next=` goes through `safeNext()` so a link can't lead off the site.
- Secrets only in the host's environment configuration, never in the repo.
- Dependabot and `pnpm audit` in CI.

## How this design absorbs future features

| Future feature | What it needs | Already in place |
|----------------|---------------|------------------|
| Native mobile app | A stable API | `/api/v1` over `core` |
| Subscriptions | A way to gate features | `entitlements` checked in `core` |
| AI recommendations | Embeddings and an LLM call | `pgvector` in the same Postgres; worker for slow jobs |
| MCP server | Tools with typed input | `core` functions + Zod schemas map one-to-one to tools |
| Another data source | A second provider | `GameProvider` interface |
| More languages | Translatable strings | Translation files from the first commit |
| Bigger scale | Read replicas, a search service, a cache | Each can be added without changing the shape |

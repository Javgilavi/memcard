# 06 – Task backlog

Tasks are grouped by release (see [05](05-roadmap-releases.md)) and listed in the order they should be done. Size: **S** = an evening, **M** = a few evenings, **L** = a week or more of part-time work.

Once we commit to starting, each task becomes a GitHub Issue with the release as its milestone.

**Progress:** branch `v0.1` covers R0, most of R1, and parts of R2/R3 pulled forward (follows and feed, browse, stats, avatars) — ticked below. Validation (V1–V7) was skipped by choice; it is still worth doing before inviting testers.

## Splitting the work

A suggested split so we rarely block each other. Swap freely.

| Track | Owns | Tags below |
|-------|------|------------|
| **Product and interface** | Design system, pages, forms, mobile experience, copy | `UI` |
| **Data and platform** | Schema, catalogue sync, core logic, jobs, infrastructure | `DATA` |

Tasks tagged `BOTH` need a decision or a pairing session.

---

## Validation

- [ ] V1 · Write the interview guide: 8 open questions, no pitching — S · `BOTH`
- [ ] V2 · Run 15 interviews and write a one-page summary — L · `BOTH`
- [ ] V3 · Decide the name; check trademark databases (EUIPO, USPTO) and register domain and social handles — S · `BOTH`
- [ ] V4 · Design three mockup screens: game page, log a save, diary — M · `UI`
- [ ] V5 · Landing page with waitlist form — S · `UI`
- [ ] V6 · Share the landing page; record sign-ups against our target — S · `BOTH`
- [ ] V7 · Go / change angle / stop decision, written down in this repo — S · `BOTH`

## R0 — Foundations

- [x] F1 · Monorepo skeleton: pnpm, Turborepo, TypeScript, lint, format — S · `DATA`
- [x] F2 · Next.js app with Tailwind and translation files wired up — S · `UI`
- [x] F3 · Local development: Docker Compose for Postgres, seed script, README setup steps — S · `DATA`
- [x] F4 · CI on pull requests: lint, typecheck, test, build — S · `DATA`
- [ ] F5 · Production and preview deployments; domain and Cloudflare — M · `DATA` — *Free test deployment ready: Vercel + Neon, guide in [deploy.md](deploy.md). Domain and Cloudflare still to do.*
- [x] F6 · Drizzle schema v1: users, games, platforms, genres, companies — M · `DATA`
- [x] F7 · Register Twitch developer app; IGDB client with rate limiting and retries — S · `DATA`
- [x] F8 · Bulk catalogue import job — M · `DATA` — *v0.1: `pnpm catalogue:import`; untested against the live IGDB API (no credentials yet).*
- [x] F8b · Every known game from Wikidata (~175k, weekly) with Steam art, batched importer, Coming soon — M · `DATA` — *See [11](11-game-data-sources.md).*
- [x] F9 · Nightly incremental sync job and worker deployment — M · `DATA` — *v0.1: worker schedules it at 03:30 UTC; skips itself without IGDB credentials.*
- [x] F10 · Design tokens: colour, type, spacing, radius, the notch motif — M · `UI`
- [x] F11 · Base components: button, input, dialog, card, cover, rating blocks — L · `UI`
- [x] F12 · Auth: email sign-up and sign-in, Google and Discord, handle selection — M · `DATA` — *v0.1: email + password done; Google/Discord wired but switched on only when their keys are set.*
- [x] F13 · App shell: navigation, layout, empty states, error pages — M · `UI`
- [ ] F14 · Sentry and uptime check — S · `DATA` — *v0.1: not started; needs a Sentry account.*

## R1 — Private alpha

- [x] A1 · Search: `pg_trgm` index, API, instant-search box — M · `DATA` + `UI`
- [x] A2 · Game page: details, cover, platforms, related editions — M · `UI`
- [x] A3 · Schema: library entries, saves, sessions, reviews — M · `DATA`
- [x] A4 · Core: set status, create/edit/delete a save, with permission tests — M · `DATA`
- [x] A5 · "Log a save" sheet, tuned for one-hand phone use — L · `UI`
- [x] A6 · Rating blocks control with half steps, keyboard and touch — S · `UI`
- [x] A7 · Review editor with spoiler toggle; spoiler-hidden rendering — M · `UI`
- [x] A8 · Sessions: add from the game page and from "currently playing" — M · `BOTH`
- [x] A9 · Diary view by month — M · `UI`
- [x] A10 · Profile page: Slots, recent saves, counts — M · `UI`
- [x] A11 · Queue page with sorting and filters — S · `UI`
- [x] A12 · Game stats job: average, histogram, counts — S · `DATA` — *v0.1: recomputed on every save change, plus an hourly repair job.*
- [x] A13 · Settings: profile, avatar upload to R2, email, password — M · `BOTH` — *v0.1: profile, slots, pixel avatars and picture upload done (stored on local disk behind a storage interface; R2 when we deploy). Password change done (Settings → Account); so is email change, for accounts with a password: a link to the new address makes the change (`core/email-change.ts`).*
- [x] A14 · End-to-end tests for sign-up, search, log, review — M · `DATA`
- [ ] A15 · Invite 20 testers; collect feedback in one shared document — S · `BOTH`

## R2 — Closed beta

- [x] B1 · Follows and activity table; write activities from core — M · `DATA` — *v0.1: follows done; the feed reads saves directly, no separate activities table yet.*
- [x] B2 · Feed page with cursor pagination — M · `UI` — *v0.1: on the home page; the home page shows the latest, `/feed` has everything, page by page. What a friend logs on one day is one entry (`groupFeed`), except their reviews.*
- [x] B3 · Likes on reviews — S · `BOTH` — *On game pages, the home page and each review; the author gets a notification.*
- [x] B4 · Shelves: create, reorder, notes, visibility — L · `BOTH` — *Public or private; other players' shelves are listed, sorted and searched on `/shelves`.*
- [x] B5 · Steam link (OpenID) and owned-games import with playtime — L · `DATA` — *v0.1: plus playtime-delta sessions every hour, private profiles via the user's own key, and League of Legends via the Riot API. Untested against live Steam/Riot until keys are added.*
- [ ] B6 · Backloggd export and generic CSV import with a preview-and-match step — L · `DATA` — *Generic CSV import done (Settings → Connections → Import your games), with a preview and close-match checks. Backloggd has no export API, so it comes in through any CSV a player makes.*
- [x] B7 · Import progress interface and unmatched-games resolver — M · `UI` — *Each game not found (or only closely matched) gets a search to pick the right game by hand, or Skip; counts of matched / picked by hand / skipped / still to pick update as the player decides, and the summary links to the diary and queue.*
- [x] B8 · Reports, blocking, and the moderation queue — L · `BOTH` — *Reviews, shelves and profiles can be reported like comments and community posts; one moderation page; hiding tells the writer why; blocking from a profile, listed in Settings; blocks also hide shelves and discussions (game pages, thread lists, profiles). Suspending accounts and appealing decisions came later (docs/03, "Decisions, suspensions and appeals"), then a reason for illegal content, answers to whoever reported, and an email to moderators.*
- [x] B9 · Rate limiting on auth and write endpoints — S · `DATA` — *Per-account hourly limits on every write (`core/limits.ts`), counted in Postgres; sign-in keeps Better Auth's per-IP limit, in memory per instance (trade-off in docs/03).*
- [x] B10 · Data export and account deletion — M · `DATA` — *Settings → Account → Your data: a JSON download and deletion confirmed by handle and password.*
- [ ] B11 · Invite codes and waitlist batches — S · `DATA`
- [ ] B12 · Terms, privacy policy, community guidelines, contact address — M · `BOTH` — *Privacy policy (`/privacy`) and community guidelines (`/guidelines`) drafted in plain words from what the code does (`web/content/legal.ts`), linked from the footer and sign-up; contact address from `CONTACT_EMAIL`. Still to do: both of us read and agree them, set the address, and decide whether we need separate terms of service.*
- [x] B13 · Transactional email: verification, password reset — S · `DATA` — *Password reset: Brevo or Resend through `integrations/email.ts` (setup in [deploy.md](deploy.md)), single-use one-hour links, every session signed out afterwards. Verification: new email sign-ups get a link and can't post public text until they follow it; older and Google/Discord accounts count as verified.*
- [ ] B14 · Product analytics events for the success measures — S · `DATA`

## R3 — Public 1.0

- [x] P1 · Logged-out home page and popular-this-week sections — M · `UI` — *`core/home.ts`: popular this week (all-time fallback), new reviews, shelves people made, pitch; cached 5 minutes.*
- [x] P2 · Browse pages by platform, genre, year — M · `BOTH` — *v0.1: `/games` with genre, platform and five sorts, endless scroll.*
- [x] P3 · SEO: metadata, canonical URLs, sitemap, structured data for games and reviews — M · `DATA` — *robots.txt, a sitemap index split into parts (games with art, profiles, reviews), canonical addresses and descriptions, schema.org `VideoGame` and `Review` data. Submit `/sitemap-index.xml` in Google Search Console once there's a domain.*
- [x] P4 · Social preview images generated per game, review and profile — M · `UI` — *Share cards (cover in its genre frame, pixel title, rating blocks, review excerpt, the four Slots) plus a Share button that opens the phone's share sheet or copies the link.*
- [x] P5 · PWA: manifest, icons, install prompt, offline fallback — S · `UI` — *Manifest, card icons (incl. maskable and Apple), and a service worker that only shows an offline page (it caches nothing else). `/install` has a button for the browsers that let a page ask, and the steps for the others.*
- [x] P6 · Comments on reviews and shelves — M · `BOTH` — *Shelves can be liked too; one comments section and one moderation queue for both*
- [x] P7 · Notifications: in-app list and email digest — M · `BOTH` — *In-app inbox (likes, comments, new followers, community replies, moderation notices) with a bell in the header; opt-in weekly email digest with one-click unsubscribe (docs/deploy.md).*
- [x] P8 · Personal stats page — M · `BOTH`
- [x] P9 · Caching for logged-out pages — S · `DATA` — *On Vercel's network instead of Cloudflare's: `VISITOR_PAGES` in `next.config.ts`, cleared by `lib/visitor-copies.ts`.*
- [x] P10 · Accessibility audit and fixes — M · `UI` — *Every page with axe (best practices too) in both themes, at 320 pixels, with wider text, with the keyboard and in high contrast; what it found is fixed and `e2e/accessibility.spec.ts` keeps it so. Still worth doing: an hour with a real screen reader.*
- [ ] P11 · Performance pass against the 2.5 s target — M · `BOTH`
- [x] P12 · Backup restore drill — S · `DATA` — *A daily copy of what players made goes to a private store (`packages/db/src/backup.ts`, `docs/deploy.md`, "Backups"), and a test restores one on every change. Tried with 9,000 accounts, with `pnpm db:restore` and with `psql`: every player's table came back the same, and importing the catalogue again added no game twice.*
- [x] P13 · Public changelog and roadmap pages — S · `UI` — *`/changelog` ("What's new") and `/roadmap` from one data file, `apps/web/src/content/updates.ts`; linked from a new site footer and Settings, with a "New" dot for signed-in players. Add an entry with each feature.*
- [ ] P14 · Launch posts and launch-day watch rota — S · `BOTH`

## R4 — Supporter tier

- [ ] M1 · Written confirmation of IGDB commercial terms — S · `BOTH` · **blocks the rest**
- [ ] M2 · Decide who legally receives the money and register accordingly — M · `BOTH`
- [ ] M3 · Payments provider account and products — S · `DATA`
- [ ] M4 · Subscriptions and entitlements schema; webhook handler — M · `DATA`
- [ ] M5 · Pricing page, checkout, billing portal link — M · `UI`
- [ ] M6 · Entitlement checks in core; supporter badge — S · `DATA`
- [ ] M7 · Supporter features: advanced stats, year in review, profile themes — L · `BOTH` — *A free year in review shipped early as Wrapped (`/u/<handle>/wrapped/<year>`), to bring people in; supporter extras can build on it.*

## R5 — Open platform

- [ ] O1 · Personal access tokens and per-token rate limits — M · `DATA`
- [ ] O2 · OpenAPI document and developer docs page — M · `DATA`
- [x] O3 · MCP server: read-only tools first — M · `DATA` — *`/mcp`: public game data.*
- [ ] O4 · OAuth for MCP and third-party apps; write tools — L · `DATA` — *Done for AI assistants (`/mcp/me`, Settings → Connected assistants); other apps still to do.*
- [x] O5 · "Similar games" — M · `DATA` — *By weighted labels and genres rather than embeddings (`core/similar.ts`): no model to run, and it can say why. Games picked for each player come from the same (`core/suggestions.ts`, `/for-you`).*
- [ ] O6 · "What should I play next" — L · `BOTH` — *A first, non-AI version shipped: `/next` picks from the queue by mood (catalogue tags), with a reroll.*
- [ ] O7 · Natural-language search — M · `BOTH`
- [ ] O8 · Per-user AI usage limits and a cost dashboard — S · `DATA`

## R6 — Native mobile

- [ ] N1 · Expo app skeleton sharing types and tokens — M · `UI`
- [ ] N2 · Core screens: feed, search, game, log, diary, profile — L · `UI`
- [x] N3 · Push notifications — M · `DATA` — *In the website itself (web push), on Android, computers and iPhones with memcard on the Home Screen; the store apps will need their own.*
- [ ] N4 · In-app subscriptions synced to entitlements — L · `DATA`
- [ ] N5 · Store listings, screenshots, review submission — M · `BOTH`

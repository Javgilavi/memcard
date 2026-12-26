# 02 – Product requirements

## Who it is for

**Primary:** people who play several games a year and like to remember and talk about them — the person who already keeps a list in Notes, a spreadsheet, or Backloggd.

**Not for (at first):** collectors cataloguing physical copies, achievement hunters, competitive players tracking ranks. These are different products.

## Vocabulary

We use our own words so the product does not read as a Letterboxd clone. See [09](09-brand-design.md).

| Term | Meaning |
|------|---------|
| **Save** | One logged playthrough of a game by a user (the core object) |
| **Session** | A dated entry inside a save: "played 2h, reached chapter 4" |
| **Queue** | Games you intend to play (the backlog) |
| **Slots** | The four games pinned to the top of your profile |
| **Shelf** | A user-made list of games |
| **Blocks** | The rating unit: 1–5, in halves |

## Functional requirements

Priority: **M** = must have for public v1, **S** = should have soon after, **L** = later.

### Accounts and profile

| ID | Requirement | Pri |
|----|-------------|-----|
| A1 | Sign up and sign in with email (magic link or password), with Steam and with Google / Discord | M |
| A2 | Public profile: avatar, bio, four Slots, recent saves, counts | M |
| A3 | Private account option (followers approved manually) | S |
| A4 | Export all my data as a file; delete my account and data | M |
| A5 | Connect Steam to import owned games and playtime | S |

### Games catalogue

| ID | Requirement | Pri |
|----|-------------|-----|
| G1 | Game page: cover, title, release date, platforms, genres, developer, summary | M |
| G2 | Search by title that tolerates typos and returns results in under 200 ms | M |
| G3 | Browse by platform, genre, year, and popularity on our site | M |
| G4 | Game page shows average rating, rating distribution, recent and popular reviews | M |
| G5 | Editions, DLC and remakes linked to their parent game | S |
| G6 | "Report wrong data" on a game page | S |

### Logging — the core

| ID | Requirement | Pri |
|----|-------------|-----|
| L1 | Set a status on a game: Playing, Finished, Dropped, Paused, Queued, Wishlist | M |
| L2 | Create a save with platform, start date, finish date, rating, and "replay" flag | M |
| L3 | Rate in half-block steps from 0.5 to 5 | M |
| L4 | Write a review with a spoiler flag that hides the text until tapped | M |
| L5 | Add sessions to a save: date, optional duration, optional note | M |
| L6 | Logging a finished game takes under 15 seconds and three taps on a phone | M |
| L7 | Diary view: everything I played, by month | M |
| L8 | Multiple saves for the same game (replays, different platform) | S |
| L9 | Import from Backloggd export, CSV, and Steam | S |

### Social

| ID | Requirement | Pri |
|----|-------------|-----|
| S1 | Follow and unfollow users | M |
| S2 | Activity feed of people I follow | M |
| S3 | Like a review or a shelf | M |
| S4 | Comment on a review or a shelf | S |
| S5 | Create shelves: ordered or unordered, with notes per game, public or private | M |
| S6 | Notifications for follows, likes and comments | S |
| S7 | Block a user; report a review, comment or profile | M |

### Discovery and stats

| ID | Requirement | Pri |
|----|-------------|-----|
| D1 | Home page with popular games, reviews and shelves this week | M |
| D2 | Personal stats: games per year, by platform, by genre, hours, average rating | S |
| D3 | "What should I play next" picker over my Queue | L |
| D4 | Year-in-review page, shareable as an image | L |

### Administration

| ID | Requirement | Pri |
|----|-------------|-----|
| M1 | Moderation queue for reports; hide content; suspend a user | M |
| M2 | Admin view of sign-ups, activity and errors | S |

## Non-functional requirements

| Area | Requirement |
|------|-------------|
| **Performance** | Game and profile pages render on the server and are readable within 2.5 s on a mid-range phone on 4G (Largest Contentful Paint). |
| **Mobile** | Designed for a 375 px screen first. Installable as a PWA at v1. |
| **Accessibility** | WCAG 2.2 AA: keyboard operable, contrast ≥ 4.5:1 for text, works with a screen reader. |
| **SEO** | Every game, review, shelf and public profile has a stable URL, server-rendered HTML, and social preview image. Search traffic to game pages is our main free growth channel. |
| **Security** | Passwords never stored in plain text; sessions in HTTP-only cookies; rate limits on auth and write endpoints; all input validated on the server. |
| **Privacy** | GDPR-compliant from day one: minimal data, export, deletion, no third-party trackers without consent. |
| **Availability** | Best effort, target 99.5%. Daily database backups, restore tested once before launch. |
| **Internationalisation** | English at launch. All interface text in translation files from the start so Spanish and others can be added without refactoring. |
| **Cost** | Runs for under €50/month until 10,000 monthly active users. |

## Explicitly out of scope for v1

- Native iOS / Android apps (PWA instead)
- Direct messages, groups, forums
- Achievements and trophy sync
- PlayStation, Xbox, Nintendo library import (no official public APIs)
- Our own game database editing tools
- Paid tiers
- Any AI feature

Each of these is a reasonable later addition. None is needed to find out whether people want the product.

## Success measures

| Stage | Measure | Target |
|-------|---------|--------|
| Alpha | Testers who log 5+ games in the first week | 50% of 20 |
| Beta | Users active in week 4 after joining | 25% |
| Public v1 | Registered users 3 months after launch | 2,000 |
| Public v1 | Saves logged per active user per month | 4+ |
| Before adding paid tier | Monthly active users | 5,000+ |

Week-4 retention is the number that matters. If people do not come back to log their next game, nothing else in this document helps.

# 05 – Roadmap and releases

## Assumption

Two people, each about 10 hours a week. If we have more or less time, scale the dates; keep the order.

## Timeline

```mermaid
gantt
    dateFormat  YYYY-MM-DD
    axisFormat  %b
    title Memcard – path to public launch
    section Before code
    Validation (interviews, landing page)   :v, 2026-10-05, 2w
    section Build
    R0 Foundations                          :r0, after v, 3w
    R1 Private alpha                        :r1, after r0, 6w
    R2 Closed beta                          :r2, after r1, 6w
    R3 Public 1.0                           :r3, after r2, 5w
    section After launch
    R4 Supporter tier                       :r4, after r3, 6w
    R5 Open API, MCP, AI                    :r5, after r4, 8w
    R6 Native mobile app                    :r6, after r5, 12w
```

Public launch lands roughly **22 weeks** after we start — around mid-March 2027 if we begin on 5 October 2026.

## Releases

### Validation — 2 weeks
**Goal:** find out whether to build, and which angle.
- 15 conversations with people who track games
- Landing page with brand, mockups and a waitlist
- Name, domain and handles secured

**Exit:** the bar set in [01](01-viability.md#validate-before-building) is met, or we change the angle.

### R0 — Foundations — 3 weeks
**Goal:** an empty app that deploys itself, with real games in the database.
- Monorepo, CI, preview deployments, production environment
- Database schema and migrations
- IGDB import: games, platforms, genres, covers
- Design tokens and base components
- Sign up and sign in

**Exit:** we can sign in on the production URL and see a game page.

### R1 — Private alpha — 6 weeks
**Goal:** the core loop works for one person. *Audience: us and ~20 friends.*
- Search
- Game pages
- Status, saves, ratings, reviews with spoiler flag
- Sessions and the diary view
- Profile with Slots
- Queue

**Exit:** half of testers log five or more games in their first week without being asked.

### R2 — Closed beta — 6 weeks
**Goal:** it is social, and it is safe to let strangers in. *Audience: the waitlist, invite codes, 200–500 people.*
- Follow, activity feed, likes
- Shelves
- Import from Steam, Backloggd export and CSV
- Reports, blocking, moderation queue
- Data export and account deletion
- Terms, privacy policy, community rules

**Exit:** 25% of beta users are still active in their fourth week.

### R3 — Public 1.0 — 5 weeks
**Goal:** anyone can join, and search engines can find us.
- Open registration
- Logged-out home page and SEO: metadata, sitemap, social preview images
- PWA install
- Comments and notifications
- Personal stats
- Performance and accessibility pass
- Backup restore tested

**Exit:** launched publicly; the site survives launch-day traffic.

### R4 — Supporter tier — about 6 weeks, when retention justifies it
**Goal:** cover costs.
- Paid tier, checkout, billing portal — see [07](07-monetization.md)
- Supporter features: advanced stats, year in review, profile customisation
- IGDB commercial terms confirmed in writing **before** this release

**Entry condition:** 5,000+ monthly active users and stable week-4 retention. Charging earlier earns almost nothing and costs focus.

### R5 — Open platform — about 8 weeks
**Goal:** be the tracker that works with everything else.
- Public REST API with personal tokens and documentation
- MCP server
- "What should I play next" and natural-language search — see [08](08-ai-and-mcp.md)

### R6 — Native mobile — about 12 weeks
**Goal:** be on the app stores.
- Expo app for iOS and Android on the public API
- Push notifications
- In-app subscriptions

## Later ideas, unscheduled

- Spanish and other languages
- Year-in-review shareable cards
- Clubs: play the same game together for a month
- Editorial: staff picks, guest shelves
- Browser extension to log from a store page
- Community corrections to game data
- Imports from PlayStation, Xbox, Nintendo if official access ever appears

## How we launch

1. **Alpha:** people we know. Watch them use it; fix what confuses them.
2. **Beta:** invite the waitlist in batches of 50. Each user gets three invite codes — scarcity helps.
3. **Public:** a post each in the communities where we are already active, a "Show HN", and a short honest write-up of why we built it. Ship the import tool *before* this, because "bring your Backloggd history in one click" is the pitch.
4. **After:** a public changelog and a visible roadmap. Responsiveness is the one area where two people can beat anyone.

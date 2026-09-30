# 01 – Viability and competitors

## Short answer

The product is **viable to build and cheap to run**, but our starting assumption — that nothing like it exists — is wrong. Several products already call themselves "Letterboxd for games", and one of them has real scale. We should only proceed with a clear reason for someone to choose us over them.

## What already exists

| Product | What it is | Scale / model | Weak spots |
|---------|-----------|---------------|------------|
| **Backloggd** | The closest thing to Letterboxd for games. Ratings, reviews, lists, journal, follows. Web only. | Reported ~650K registered users at end of 2025, up from ~350K a year earlier. One full-time developer, funded by a $3/month Patreon tier with ~1,800 paying backers. | No native mobile app (reported as a long-standing top request). No official public API. Nothing that helps you choose what to play next. |
| **GG** (ggapp.io) | Mobile-first tracker with iOS and Android apps. | Freemium, about $4.99/month premium. | Smaller community; collection-focused more than writing-focused. |
| **Grouvee** | Older "Goodreads for games": shelves, backlog, reviews. | Small, long-running. | Dated design, slow feature pace. |
| **Infinite Backlog** | Library manager that imports from Steam, PlayStation, Xbox, GOG. | Freemium. | Strong on import and stats, weak on social and reviews. |
| **HowLongToBeat** | Completion-time database with tracking bolted on. | Large traffic, ad-funded. | People use it as a reference, not a social home. |
| **Glitchwave** | Games section of Rate Your Music / Sonemic. | Niche, critic-minded community. | Dense interface, invite-era feel. |
| **SavePoint**, **RAWG**, **Playnite**, **Completionator**, **Stash** | Assorted trackers and launchers. | Mixed. | Each covers one slice. |

**How much to trust these numbers.** The Backloggd user and Patreon figures come from a blog (twoaveragegamers.com) that sells a competing tracker, SavePoint. They are plausible and consistent across its articles, but they are not from Backloggd itself. Verify on Backloggd's Patreon page before quoting them to anyone.

### The reference point: Letterboxd

- Reported 30M+ members in 2026.
- Free tier with ads, **Pro at $19/year**, **Patron at $49/year**.
- Took over a decade to get there. It launched in 2011 and only grew fast from 2020.

Two lessons: the model works at scale, and it is slow.

## What the numbers mean for us

Backloggd, the category leader, earns roughly 1,800 × $3 ≈ **$5,400 a month** from ~650K users. That is about **0.3% of users paying**. It supports one person.

Applied to us, at €20/year:

| Registered users | Paying at 0.3% | Paying at 1% | Yearly revenue range |
|------------------|----------------|--------------|----------------------|
| 1,000 | 3 | 10 | €60 – €200 |
| 10,000 | 30 | 100 | €600 – €2,000 |
| 100,000 | 300 | 1,000 | €6,000 – €20,000 |
| 500,000 | 1,500 | 5,000 | €30,000 – €100,000 |

So: hosting is covered from a few thousand users, and nobody quits their job below six figures of users. Plan accordingly.

## Where the gap is

Films and games are logged differently, and the existing products mostly copy the film model. That is the opening.

1. **Games are played over time.** A film is one evening. A game is 40 hours across two months, abandoned and resumed. A real *play diary* — sessions, progress notes, "where I left off", impressions that change — fits the medium better than a single rating on a finish date.
2. **Mobile.** The leader is web-only. People log things from the sofa with a phone. A good installable app (PWA first, native later) is a concrete, visible advantage.
3. **Deciding what to play.** Everyone has a backlog and nobody knows what to pick tonight. Length, mood, platform owned, what friends finished — this is a useful feature the leader does not have.
4. **Openness.** No incumbent has a proper public API. An API plus an MCP server (see [08](08-ai-and-mcp.md)) makes us the tracker that works with other tools, and attracts exactly the technical early adopters who write reviews.
5. **Import.** Switching cost is the main reason people stay put. A one-click import from Backloggd exports, Steam, and CSV removes it.

**Recommended angle:** *the play diary* (point 1) delivered mobile-first (point 2), with import (point 5) to make switching painless. Points 3 and 4 come after launch.

Do not try to win on the size of the game database or on having more features. We will lose both.

## What works against us

- **Network effects.** A social site with no people is empty. The first 1,000 users are the hardest part of the whole project, harder than any code.
- **A capable incumbent.** Backloggd's developer is full-time and shipping. If our advantage is a single feature, they can add it.
- **Data dependency.** We do not own the game catalogue. See [10](10-risks-legal.md).
- **Two people, part-time.** Scope discipline matters more than technology choice.

## Validate before building

Two weeks, almost no code, before committing five months:

1. **Talk to 15 people** who already use Backloggd, GG or a spreadsheet. Ask what annoys them and what they would switch for. Do not pitch.
2. **Put up a landing page** with the brand, three screenshots (mockups are fine) and an email waitlist. Share it in two or three gaming communities where we are already members.
3. **Set a bar in advance.** For example: 200 waitlist sign-ups and at least 5 of 15 interviewees naming a problem our angle solves. If we miss it, change the angle before writing the product.

## Verdict

| Question | Answer |
|----------|--------|
| Can two people build it? | Yes. Nothing here is technically hard. |
| Can we afford to run it? | Yes. Tens of euros a month at the start. |
| Is it original? | No. The category exists and has a leader. |
| Is there room for another? | Yes, with a specific angle and a better mobile experience. |
| Will it make money soon? | No. |
| Should we do it? | Yes, if we want to build and run this for years and enjoy it. No, if the goal is income within a year. |

## Sources

- [Best Letterboxd alternatives for gamers, 2026](https://www.twoaveragegamers.com/best-letterboxd-alternatives-for-gamers-who-track-everything-2026/) — competitor overview (published by a competitor)
- [Backloggd review](https://www.twoaveragegamers.com/backloggd-review/) and [State of game tracking 2026](https://www.twoaveragegamers.com/state-of-game-tracking-2026-the-complete-industry-report/) — user and Patreon figures (same publisher)
- [Backloggd on Patreon](https://www.patreon.com/backloggd)
- [Backloggd alternatives on AlternativeTo](https://alternativeto.net/software/backloggd/)
- [Letterboxd on Wikipedia](https://en.wikipedia.org/wiki/Letterboxd) — member count and pricing
- ["Tracking sites: no one seems to get it right"](https://dynamicdonut.bearblog.dev/tracking-sites-2) — a user's view of the gaps

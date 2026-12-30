# 10 – Risks and legal

> This is a planning checklist, not legal advice. Before taking payments or opening to the public, an hour with a lawyer or accountant who knows online services in our country is money well spent.

## Risks

| # | Risk | Likelihood | Impact | What we do about it |
|---|------|-----------|--------|---------------------|
| 1 | **Nobody switches.** People are settled on Backloggd or a spreadsheet. | High | Fatal | Validate first ([01](01-viability.md)); build import early; lead with one clear difference, not parity. |
| 2 | **Cold start.** An empty social site gives no reason to stay. | High | High | Make the product useful alone (diary, stats, queue) before it is useful socially; seed with invited communities; show site-wide popular activity to new users. |
| 3 | **Game data dependency.** IGDB changes terms, limits or prices, or forbids our use. | Medium | High | Mirror data locally; provider interface; our own game IDs; confirm commercial terms in writing before R4; keep RAWG and Wikidata as fallbacks. |
| 4 | **We run out of energy.** Side projects die at month three. | High | Fatal | Small releases with real users early; a fixed weekly rhythm; ruthless scope — the out-of-scope list in [02](02-product-requirements.md) is there to be obeyed. |
| 5 | **The incumbent ships our advantage.** | Medium | Medium | Do not rest on one feature. Speed of response and an open platform are harder to copy than a screen. |
| 6 | **Moderation load.** Reviews attract spam, abuse and review-bombing. | Medium | Medium | Reports, blocking and rate limits at beta; new accounts limited for their first days; automated flagging later. |
| 7 | **Costs spike.** A traffic surge or AI usage produces a large bill. | Low | Medium | Spending caps and alerts; caching; per-user AI limits. |
| 8 | **Security incident.** | Low | High | The baseline in [03](03-architecture.md); no card data held by us; minimal personal data; backups. |
| 9 | **Name or trademark conflict.** | Medium | Medium | Check before buying domains and designing a logo (task V3). |
| 10 | **We disagree.** About direction, money or ownership. | Medium | High | Write down the agreement below before launch. |

## Third-party data and platforms

| Source | What we need to respect |
|--------|------------------------|
| **IGDB / Twitch** | Use under the Twitch Developer Service Agreement. Rate limit reported as 4 requests/second. **Commercial-use terms are unconfirmed** — the official documentation could not be read during this research and secondary sources conflict. Ask IGDB directly and keep the answer. |
| **Steam Web API** (connected accounts) | Free with an API key, about 100,000 calls per day. The key must stay secret. We must not imply endorsement by or affiliation with Valve. A user's library is only readable with our key if their game details are public; with their *own* key Steam returns it regardless, so users may paste one — we encrypt it, use it only to read their library, their wishlist and their list of friends, and delete it on request or disconnect. The terms let us read data about a user only when that user asks for it: the wishlist is read once they ask to have it here, until they say stop, and the list of friends when they press the button, never kept, and only friends who pressed it too are shown to each other. Private and empty libraries look identical in the API, so we tell the user what to check. |
| **Riot Games API** (League of Legends) | Development keys expire every 24 hours and are for prototypes only; a public launch needs a registered **production** key, which requires an approved product description. Read Riot's developer policies before launch. Rate limits: 20 requests/second, 100 per 2 minutes on development keys — the sync paces itself and backs off on 429. |
| **Epic Games Store** | No official API for player libraries or playtime. Checked again in October 2026: the third-party APIs on Epic's 2026 roadmap haven't produced one, the Epic Online Services Ecom API only checks ownership for a game's own publisher, and Epic staff say library data isn't exposed. Unofficial launcher endpoints break the terms and risk users' accounts. Not supported until there is an official way; check again when Epic ships its cross-platform library. |
| **GOG** | No documented API for player libraries (checked October 2026). Tools such as Heroic, Lutris and Playnite read libraries through the GOG Galaxy client's own endpoints and OAuth client id, which means presenting ourselves as GOG Galaxy: against the terms, and it can break or be blocked at any time. GOG's official route, Galaxy integrations, is a plugin inside the Galaxy app, not a web API. Not supported until there is an official way. |
| **Steam store data and SteamSpy** (automatic discovery) | Used: Steam's public store endpoints (`IStoreBrowseService/GetItems`, charts, featured lists) and SteamSpy's public API. These need no key but are not formally documented for third parties and can change; we cache everything in our database and pages never wait for them, except when a player presses a button that asks (bring my Steam games or wishlist, look for sales). Prices are those of the country a player chose, shown to that player only, as Steam writes them and with the day they end; Steam is asked once a day about the games those players wish for, and never told who they are. A price that nobody has checked for two days is hidden. Store descriptions and cover art belong to the publishers — fine for a private prototype; review before public launch, and prefer IGDB (licensed) data where both exist. Do not imply endorsement by Valve. |
| **Wikidata** (full catalogue) | CC0 public domain: free for any use, no attribution required (we credit it anyway in docs). Queried through QLever, a University of Freiburg research mirror; be gentle (once a week, one question after another, waiting when it says so) and identify ourselves with a User-Agent. Data quality is community-maintained: wrong dates or genres get fixed upstream and arrive with the next weekly refresh. |
| **Wikipedia** (introductions) | Text under CC BY-SA 4.0: shown only with a link to the article and the licence and a note that it is shortened; never mixed into our own summaries. Read through the official API, on demand and cached for 30 days, with a User-Agent that identifies us. |
| **RAWG** (fallback) | Free for commercial use under 100,000 monthly users or 500,000 page views; requires attribution with a link on every page using the data; forbids building a RAWG clone. |
| **PlayStation, Xbox, Nintendo** | No official public APIs for user libraries. Unofficial methods break terms of service and break often. Out of scope. |
| **Backloggd and others** | We import only files that users export themselves. We do not scrape other sites. |
| **Cover art and screenshots** | Copyright belongs to publishers. Showing covers to identify a game is standard practice across the industry and tolerated, but it is not a licence. Use the provider's images as provided, do not modify them, and respond promptly to takedown requests. Well-known games without official art get a label we draw ourselves (`apps/web/scripts/labels`): what the game is about, never its logo or characters, and the game's page says it's ours. |
| **Game and console trademarks** | Use names to refer to products, never in our logo or in a way that suggests partnership. Our memory-card motif must stay generic and not imitate a specific manufacturer's product. |

## Privacy (GDPR)

We will have users in the EU from the first day, so GDPR applies wherever we are based.

- [x] Privacy policy stating what we collect, why, how long, and who processes it — *`/privacy`, a draft for both of us to review; update `web/content/legal.ts` when a provider or what we store changes*
- [x] Collect the minimum: email, handle, what the user chooses to post
- [x] Data export and account deletion, self-service (requirements A4)
- [ ] Data processing agreements with each provider (most offer a standard one to accept online)
- [ ] EU hosting region for the database where possible
- [x] Cookie-free analytics so no consent banner is needed; a banner becomes mandatory if we add ads or tracking — *no analytics at all today; only the sign-in cookies*
- [x] Minimum age in the terms (16 is the safest single threshold across the EU) — *in the privacy policy and on sign-up*
- [ ] A contact address for privacy requests — *shown on `/privacy` and `/guidelines` once `CONTACT_EMAIL` is set*
- [ ] A plan for a breach: who we must notify and within what time (72 hours to the authority)

## User content and moderation (EU Digital Services Act)

The DSA applies to any service hosting user content for EU users. Very small companies are exempt from the heavier duties such as transparency reports, but the basics apply to everyone:

- [ ] Clear terms of service that explain what is not allowed and how we moderate — *what isn't allowed and how moderation works are in `/guidelines`; full terms still to decide*
- [x] An easy way to report illegal content, and we act on reports — *a Report link on everything people write, with a reason for something illegal that asks why; people without an account write to the contact address*
- [x] Tell whoever reported something what was decided, and what they can do about it — *a notification with its own page, and another if the decision is taken back*
- [x] Tell a user why their content was removed — *in-app notice with what and the reason*
- [x] Tell a user why their account was restricted, and how to appeal a decision — *a banner and a notice with the reason, how long and a note; every decision has a page where they appeal once*
- [ ] A point of contact for authorities and users

Where people can post and report today: everything they write. Community threads and replies, comments on reviews and shelves, reviews, shelves (title, description and notes) and profiles (name, bio and picture) all have a Report link with the same five reasons (spam, harassment, unmarked spoiler, something illegal, other) and room to explain, and all reports go to one moderation page (admins only), which keeps a copy of what was reported in case it's edited before anyone looks. Reporting something illegal asks why it is, and that whoever reports it believes it to be true. Moderators dismiss a report or act on it: hide the thread, reply, comment, review or shelf, close a thread to new replies, or reset the profile's name, bio and picture to the defaults. An email tells them when reports or appeals wait, once a day at most, so nobody waits for them to open the page. Whoever reported it gets a notification with the decision, and is told to report it again with reasons if they disagree.

When moderators hide something, its writer gets a notification saying what was hidden and why (the report's reason, and a note in the moderators' own words, which they must write when it's illegal: the law it breaks and why), that someone reported it and that a person decided. It's the DSA's statement of reasons in its simplest form, and never says who reported it. It opens a page where they can appeal once, saying why; a moderator (never the player themself) keeps the decision or takes it back, with an answer if they like. Moderators can also suspend an account for a day, a week, a month or until they lift it: the player keeps their diary, reads everything and can download or delete their data, but can't write in public, like or follow, and is told why and until when, with the same way to appeal. With several moderators, the appeal shows who decided, so that someone else can look at it. Still missing: a report goes away, without an answer, when what it's about is deleted by its writer (or a comment, by the owner of the review or shelf it's under).

Players can also block each other (from a profile; listed and undone in Settings). Blocks are private, go in the blocker's data export, and stop follows, likes, comments and replies between the two in both directions.

We are generally not liable for what users post as long as we remove illegal content once we know about it. That makes the report-and-act loop (requirements S7, M1) a legal necessity, not a nicety.

## Payments (when we get there)

- [ ] A legal entity or registered individual as the seller
- [ ] VAT: handled by a merchant of record, or registered for the EU One-Stop Shop if we sell directly
- [ ] Terms of sale, clear price display, renewal reminders, easy cancellation
- [ ] EU consumers' 14-day right of withdrawal
- [ ] Income declared properly by whoever receives it

## Between the two of us

Agree in writing — a one-page document in this repo is enough — before public launch:

- [ ] **Ownership:** who owns the code, brand and domain, and in what shares
- [ ] **Accounts:** both of us are owners on every account; credentials in a shared password manager
- [ ] **Money:** who pays costs now, how they are reimbursed, how any income is split
- [ ] **Decisions:** how we resolve a disagreement
- [ ] **Leaving:** what happens if one of us stops — can the other continue, and on what terms
- [ ] **Licence:** the code stays private and proprietary unless we both agree otherwise

This is the cheapest risk on the list to remove, and the one most often skipped.

## Sources

- [Commercial use of IGDB API – Twitch developer forum](https://discuss.dev.twitch.com/t/commercial-use-of-igdb-api/23567)
- [IGDB API documentation](https://api-docs.igdb.com/) (not readable by automated fetch; read it by hand)
- [Steam Web API Terms of Use](https://steamcommunity.com/dev/apiterms)
- [Steamworks Web API overview](https://partner.steamgames.com/doc/webapi_overview)
- [RAWG API terms summary](https://providers.apievangelist.com/providers/rawg/)
- [EU Digital Services Act overview – Morrison Foerster](https://www.mofo.com/resources/insights/220920-the-eu-digital-services-act-europes-new-regime)

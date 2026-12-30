# Put memcard online (free)

> **This is how https://thememcard.com runs today.** Vercel's free plan paused the site once, in
> November 2026 (crawlers used up its CPU allowance). If that comes back, the site can move to its
> own server: [deploy-server.md](deploy-server.md).

A test deployment you can open from any phone or computer, at no cost:

- **Vercel** (Hobby plan) runs the website. Every push to `main` updates it.
- **Neon** (free plan) is the Postgres database. You create it from inside Vercel.

Everything below works from a phone browser. It takes about ten minutes.

For other hosts (when more people deploy, or the site starts making money) and buying a domain,
see [hosting-options.md](hosting-options.md).

## 1. Create the Vercel project

1. Go to [vercel.com/signup](https://vercel.com/signup) and sign up with GitHub (Hobby plan).
2. **Add New → Project**, then **Import** `Javgilavi/memcard`. If it isn't listed, choose
   **Adjust GitHub App permissions** and give Vercel access to the repository.
3. Under **Root Directory**, choose `apps/web`. Vercel reads `apps/web/vercel.json` for the rest
   (framework, build command); leave the other settings as they are.
4. Open **Environment Variables** and add:

   | Name | Value |
   |---|---|
   | `BETTER_AUTH_SECRET` | A long random string, 32+ characters. Any password generator works. Keep it secret. Don't change it: to replace it, add `BETTER_AUTH_SECRETS` below. |
   | `BETTER_AUTH_SECRETS` | Only to replace the one above: `1:` followed by a new long random string without commas, leaving `BETTER_AUTH_SECRET` as it is. Everyone signs in again once; saved Steam keys, connected assistants, notifications on phones and links in old emails keep working, except verification links: those players ask for a new one from the banner. |

5. Press **Deploy**. **This first build fails with "No database connected"**: that's expected,
   because the site can't build until it has a database. The next step adds it.

## 2. Add the database

1. In the project, open **Storage → Create Database → Neon**, pick the **Free** plan and the
   region closest to you (match the region Vercel runs your functions in, under
   **Settings → Functions**).
2. **Connect** it to the project for all environments. Vercel adds `DATABASE_URL` and
   `DATABASE_URL_UNPOOLED` for you.
3. Go to **Deployments**, open the menu on the latest one, and choose **Redeploy**.

This build creates the tables and loads the 212-game catalogue. Every later production deploy
runs any new migrations the same way (`scripts/vercel-build.sh`).

## 3. Use it

Open the address Vercel shows, like `https://memcard-xxxx.vercel.app`, and sign up as usual.

On a phone, install it like an app: open `/install`, which has a button for Android and the steps
for an iPhone. It gets the memcard card icon and opens full screen, without the address bar. With no connection it shows a short
"You're offline" page and reloads by itself when you're back online; nothing is stored for offline
use, so what you see is always current.

## How it behaves

- **Updates:** merging into `main` redeploys production, and only `main` deploys. Other branches
  and pull requests are not built on Vercel (`ignoreCommand` in `apps/web/vercel.json`): they are
  checked locally and by GitHub Actions, so Vercel's build minutes and the free plan's function
  CPU go to the live site alone. To preview a branch on Vercel anyway, write `[preview]` in the
  message of the commit you push. A preview shares the production database and never runs
  migrations, so a branch that changes the schema only works there after it's merged.
- **Database size:** Neon's free plan holds 1 GB; past that, nothing that adds data works,
  sign-ups included. Each production build log ends its database step with the size, since when
  the database has been awake, and the largest tables. Imports only write what changed, so
  re-running them doesn't grow it; if it has grown anyway, add the environment variable
  `MEMCARD_COMPACT=1` to Production, redeploy once (the build compacts every table, smallest
  first, and logs the before and after), then remove the variable.
- **Avatars** are stored in the database on Vercel (`MEDIA_STORE=database`), because Vercel's disk
  is wiped between requests.
- **Sleeping database:** the database goes to sleep after five minutes without questions, and the
  first page after that takes a second or two longer. Neon counts the time it's awake (the free
  plan includes 100 compute hours a month; its dashboard shows how many are used), so we let it
  rest: visitors' copies of pages last for hours (below), `/robots.txt` and `/sitemap-index.xml`
  ask it nothing, nor does a page that shows nothing from it to someone who isn't signed in, and the hourly job wakes
  it for a few minutes at most.
- **Free limits:** going over most of Vercel's monthly allowances pauses the site (it happened once), and it emails
  you at 75%. Nearly all the traffic is crawlers, and the allowances they use up are processor time, function runs, the
  time functions stay awake, and answers kept in Vercel's cache. What the code does about it:
  - **Signed-out visitors share copies** of the pages crawlers read (`VISITOR_PAGES` in `next.config.ts`), kept at
    Vercel's CDN for hours. Players who are signed in always get their own page. Whatever a player adds, changes or
    takes back, or a moderator hides, clears the copies that show it at once (`lib/visitor-copies.ts`); only what
    changes by itself, like the week's popular games, waits for them to grow old.
  - **A page has few addresses to follow.** No link carries something of its own for each of the 175,000 games (sign in,
    start a discussion): `SignInLink` adds where to return to when someone is about to use it.
  - **Only programs that bring players read the catalogue:** search engines, AI assistants and link previews. Any other
    that says it's one is refused there, and those that train AI models or sell SEO data, everywhere. The names are in
    `lib/crawlers.ts`, and Vercel itself does it (`routes` in `vercel.json`); `proxy.ts` runs only for the last ones (on
    other hosts) and for broken addresses, since on Vercel a proxy run counts like a page. If a search engine or an app's
    link previews can't read a game's page, add its name.
  - **Programs that pose as a browser get a small fixed page** instead of the one they ask for, so nothing runs
    (`app/browser-check`, chosen by `POSING_AS_A_CLICK` in `next.config.ts` and explained in `lib/crawlers.ts`). It only
    concerns page loads that claim to be a click on one of our links but look like none a browser makes. People hardly
    ever meet it, and a browser passes it by itself in a moment, once per visit; with cookies or JavaScript turned off
    it lets them in all the same. Vercel has a check of its own (the `challenge` action), but it can refuse a real
    browser for good, so we don't use it.
  - **Functions go back to sleep quickly:** few database connections, closed after half a second (`packages/db`).
  - **And wake up quickly:** a page loads only what it needs. Sign-in is set up when there's a session to read
    (`loadAuth` in `lib/session.ts`), what draws pictures when there's one to draw, and the covers travel only with the
    routes that draw them (`outputFileTracingIncludes` in `next.config.ts`).
  - **Vercel's cache keeps only what's asked for again:** not every game's page data (`lib/catalogue-cache.ts`).
  - **No pictures are resized by Vercel**, and links ask for their page only when someone is about to use them.

  `e2e/hosting-costs.spec.ts`, `waking-up.spec.ts`, `anonymous-cache.spec.ts` and `crawlers.spec.ts` fail if any of this
  comes undone. To see what's using the allowance, open **Observability** in Vercel and group function runs by route or user agent; what
  Vercel itself refused is under **Firewall**.
- **Is it still up?** GitHub tries the live site after every deployment and once a day
  (`.github/workflows/live-check.yml`): pages, the database, link pictures and the rules for crawlers. A failure after a
  deployment is a red cross on its commit; about the daily one, GitHub emails you. To check at any other time, run
  `node scripts/check-live.mjs https://thememcard.com` or start **Live site check** under **Actions** on GitHub.
- **Not for business:** the Vercel Hobby plan is for non-commercial use. Neon's free plan has 1 GB of
  storage, far more than a test needs.

## Make it fast: put the site next to its database

The biggest speed factor is distance. Every page asks the database a few questions in turn, and
each question travels from the server running the site to the database and back. Vercel runs the
site in Washington, D.C. (`iad1`) unless told otherwise; if the Neon database is in Europe, each
round trip crosses the Atlantic (~80–100 ms) and a page waits for several of them.

1. Find the database's region: **Storage → your Neon database**. It shows a region such as
   *AWS Europe Central 1 (Frankfurt)* or *AWS US East 1 (N. Virginia)*.
2. In Vercel open **Settings → Functions → Function Region** and pick the matching one:

   | Neon region | Vercel function region |
   |---|---|
   | US East 1 (N. Virginia) / US East 2 (Ohio) | Washington, D.C. `iad1` |
   | US West 2 (Oregon) | Portland `pdx1` |
   | Europe Central 1 (Frankfurt) | Frankfurt `fra1` |
   | Europe West 2 (London) | London `lhr1` |
   | Asia Pacific Southeast 1 (Singapore) | Singapore `sin1` |
   | Asia Pacific Southeast 2 (Sydney) | Sydney `syd1` |

3. Redeploy. Choose the region near the database even if you live elsewhere: pages travel to you
   once, database questions travel many times per page.

The site also does its part: catalogue listings are shared between visitors for a few minutes
(`apps/web/src/lib/catalogue-cache.ts`), and who's signed in is kept in a signed cookie for 5
minutes instead of looked up on every page. The first visit after the database has been idle for a
few minutes is still slower (Neon's free plan pauses it); later ones are quick.

## Fill the catalogue with every game (optional)

The first deploy loads the 212 curated games. To add every known video game (~175,000, from
Wikidata) and keep it current, let GitHub do it on a schedule:

1. In Vercel, open **Storage → your Neon database → .env.local** (or **Settings → Environment
   Variables**) and copy the value of `DATABASE_URL_UNPOOLED`.
2. In GitHub, open the repository's **Settings → Secrets and variables → Actions → New repository
   secret**, name it `CATALOGUE_DATABASE_URL` and paste the value.
3. Open **Actions → Catalogue → Run workflow**. The first run imports everything (a few minutes)
   and adds cover art and labels to the 30,000 most notable games; after that it refreshes Wikidata
   every Sunday and fills in more games every day.

The whole catalogue uses about 390 MB of Neon's free 1 GB. Each run ends its log with the size.

## Get found on Google (optional)

The site already tells search engines what to read (`/robots.txt`) and lists every page worth
finding (`/sitemap-index.xml`). To speed things up, open
[Google Search Console](https://search.google.com/search-console), add the site's address,
verify it (with Vercel, the **HTML tag** method is easiest: send the tag to whoever can deploy),
then under **Sitemaps** submit `sitemap-index.xml`. It's worth doing once the site has its own
domain, since a `vercel.app` address is harder to rank.

## Password reset and verification emails

Until an email provider is set, the site can't send "reset your password" links, so the
**Forgot your password?** link stays hidden, and new accounts aren't asked to verify their
address. Once it's set, every new email sign-up gets a verification link and can't post reviews,
comments or shelves until it's followed (older accounts aren't affected). Brevo's free plan (300 emails a day) works without
owning a domain:

1. Sign up at [brevo.com](https://www.brevo.com) (free plan).
2. **Senders, domains & dedicated IPs → Senders → Add a sender**: use an address you can open
   (your Gmail is fine) and confirm the email Brevo sends you.
3. **SMTP & API → API keys → Generate a new API key**. Copy it.
4. In Vercel, **Settings → Environment Variables**, add `BREVO_API_KEY` (the key) and
   `EMAIL_FROM` (for example `memcard <you@gmail.com>`, the sender you verified), then redeploy.

Paste the key only into Vercel, never into a chat or a commit. Emails from a Gmail sender sent
through Brevo can land in spam (new players then use **Resend email** in the banner, or
check their spam folder); once memcard has its own domain, verify the domain in Brevo (or
switch to Resend with `RESEND_API_KEY`) and they'll arrive reliably.

### With the site's own domain (how thememcard.com is set up)

- **Receiving:** [ImprovMX](https://improvmx.com) (free) forwards `hello@thememcard.com` (and a
  catch-all) to a personal inbox. DNS: `MX mx1.improvmx.com` (10), `MX mx2.improvmx.com` (20) and
  the SPF TXT `v=spf1 include:spf.improvmx.com ~all`.
- **Sending:** in Brevo, **Senders, domains & dedicated IPs → Domains → Add a domain**, choose
  **Manual**, and add the records it lists: the `brevo-code` TXT on the root, the
  `brevo1._domainkey` / `brevo2._domainkey` CNAMEs (DKIM) and `_dmarc`. Then add the sender
  `hello@<domain>` (its confirmation code arrives through the forwarding) and create a
  **Restricted** API key with only **Transactional email: All**.
- **Vercel:** `BREVO_API_KEY` (the key), `EMAIL_FROM=memcard <hello@<domain>>`,
  `CONTACT_EMAIL=hello@<domain>`, then redeploy. **Forgot your password?** appears once both
  the key and the sender are set.
- Emails start with the logo from `/icons/email-logo.png`. The round picture Gmail shows next to
  the sender comes from a Google account for that address: create one with "Use your existing
  email" and set `public/icons/icon-512.png` as its photo.

## The weekly email

Players can turn on a weekly email in **Settings → Weekly email** (it's off until they do). It
says what they played and how their goal goes, which games on their lists come out in the days
ahead, what's unread in their notifications, what the people they follow played, finished and
reviewed, and three games to play next. The goal and those three don't count as news: a quiet week
sends nothing. It needs the email provider above, plus:

1. In Vercel, **Settings → Environment Variables**, add `CRON_SECRET`: a long random string (any
   password generator). Vercel sends it to the job, and the job refuses calls without it.
2. Redeploy. `apps/web/vercel.json` already asks Vercel to call `/api/cron/digest` every day at
   08:17 UTC (`weekly-digest` under `schedules`; on the Hobby plan it may start up to 15 minutes
   later). Vercel's dashboard shows it under **Schedules**, where you can also run it now; so do
   `vercel schedules list` and `vercel schedules invoke weekly-digest`. The hourly sync of Steam and
   League accounts (`accounts-sync`) and the daily copy (`players-backup`, under "Backups") work the
   same way. Together they run about 805 times a month, of the 5,000 the Hobby plan allows.

Each run sends at most `DIGEST_DAILY_LIMIT` emails (default 50) so the free 300 a day leave room
for password resets (up to 250). Whoever isn't reached waits for the next day's run; each player
gets one email a week at most, at least six days apart, so running it twice changes nothing.
Every email has an unsubscribe link that works without signing in, and mail apps show their own
unsubscribe button (the `List-Unsubscribe` header). Previews never send it.

The same daily run emails moderators when reports or appeals wait for them (next section).

To try it locally: set `EMAIL_OUTBOX_DIR` and `CRON_SECRET` in `.env`, turn the email on for an
account that follows someone who logged a game this week, then
`curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/cron/digest`; the email lands in
the outbox folder as JSON.

## Backups

Neon goes back in time by itself, but on its free plan only six hours. So once a day (15:17 UTC,
`players-backup` under `schedules` in `apps/web/vercel.json`) the site also copies what players made to a
private store of the project at Vercel, which only the project and the account's owner can open. Each
copy is deleted after 30 days, sooner once they'd fill more than half of the free gigabyte. To turn it on:

1. In Vercel, **Storage → Create Database → Blob**, with **private** access, and connect it to this
   project for Production.
2. `CRON_SECRET` must be set, as for the weekly email above. Redeploy.

The next day there's a `backups/memcard-<day>.sql.gz` in **Storage → the store → Browser**. Download one
now and then, to have it somewhere that isn't Vercel. It has everyone's email and what they keep
private: treat it as you would the database.

**What's in it:** everything players made, and the games they have something about, with the same ids. The
rest of the catalogue isn't, because the imports bring it back, nor are sessions and links that expire:
everyone signs in again. Players' own keys are in it as they're stored, encrypted with
`BETTER_AUTH_SECRET`: without that secret they can't be read. Which tables go where is in
`packages/db/src/backup.ts`.

**To use one,** with a copy of the project (see the README) and Node installed:

1. In Vercel, **Storage → Create Database → Neon**, without connecting it to the project yet (a build
   would fill it). Copy its direct (unpooled) connection string.
2. `DATABASE_URL="<that>" pnpm db:migrate`
3. `DATABASE_URL="<that>" pnpm db:restore memcard-<day>.sql.gz`. It puts everything in or, if something
   goes wrong, nothing, and refuses a database that already has players. Without the project,
   `gunzip -c <file> | psql "<that>"` does the same.
4. Disconnect the old database from the project, connect the new one as in step 2 at the top, and
   redeploy: the build adds the curated games. For all the others, put the new address in GitHub's
   `CATALOGUE_DATABASE_URL` secret and run **Catalogue** under **Actions**, with Wikidata.

Whatever was deleted after the copy was made is back too, accounts included: delete again what you know of.

`packages/core/test/backup.test.ts` copies, wipes and restores a database on every change. To copy any database by
hand: `DATABASE_URL="…" pnpm db:backup [file]`.

## Moderators

Reports and appeals wait at `/community/moderation`, which only moderators can open; their bell counts
them, and the daily run above emails each moderator with a confirmed address when something new
waits (and once a week while things still do). There is no screen to choose moderators. In Neon's
SQL editor (Vercel → Storage → your database → Open in Neon), with the player's handle:

```sql
update users set role = 'admin' where lower(handle) = lower('<handle>');
```

`role = 'member'` takes it back. Choose at least two if you can: nobody can answer an appeal about
themselves, and a second person is a fairer judge of a colleague's decision.

## Optional settings

Add these under **Settings → Environment Variables**, then redeploy:

| Name | What it turns on |
|---|---|
| `STEAM_API_KEY` | Reading Steam libraries after **Link account** (Settings → Connections → Steam). The first import runs in the background after the sign-in, so Settings comes back at once. |
| `RIOT_API_KEY` | League of Legends match history. Development keys expire every 24 hours. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Sign in with Google. Use `https://<your address>/api/auth/callback/google` as the redirect URL. |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | Sign in with Discord, with the same pattern of redirect URL. |
| `DIGEST_DAILY_LIMIT` | Most weekly emails sent in a day (default 50). Raise it on a paid email plan. |
| `BETTER_AUTH_URL` | Only with your own domain (`https://thememcard.com`). Without it, the site uses Vercel's production address. With it, production's `*.vercel.app` addresses redirect there for good (`next.config.ts`), keeping the path. It's read while building: redeploy after changing it. |
| `CONTACT_EMAIL` | The address shown on the Privacy and Guidelines pages for privacy requests, appeals and reports by people without an account. Set it before inviting people: GDPR expects one. |

## If something goes wrong

| What you see | What to do |
|---|---|
| Build log says "No database connected" | Do step 2: connect Neon for all environments, then redeploy. |
| Error page on every route | The database is connected but the tables are missing: redeploy production. |
| Sign-in fails on a preview address | Sign in on the production address instead; previews share its accounts. |

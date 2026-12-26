# memcard on its own server (Hetzner)

> **Ready, but not in use:** https://thememcard.com runs on Vercel and Neon ([deploy.md](deploy.md)).
> Move here if Vercel's free plan stops being enough.

memcard runs on one rented server: the site, its database, HTTPS, the daily jobs and nightly
backups, all started by `deploy/docker-compose.yml`. It costs a fixed €5–8 a month, with no
usage limits, so crawlers can't pause the site the way they did on Vercel's free plan.

**How updates work:** merge a pull request into `main` and the server picks it up by itself
within about 5 minutes. It checks GitHub every 2 minutes, then builds for about 3. The old
version keeps serving while the new one builds, and a failed build leaves it running.

What runs where:

| Part | File | What it does |
|---|---|---|
| Site | `Dockerfile`, `deploy/start-web.sh` | Brings the database up to date (migrations, seed catalogue), then starts Next.js. |
| Database | `db` service | Postgres, on the server's disk. No size limit beyond the disk (40 GB). |
| HTTPS | `deploy/Caddyfile` | Certificates from Let's Encrypt, renewed by themselves. `www` redirects to the bare domain. AI-training and SEO crawlers get a 403 (robots.txt stays readable), and unknown ones get it in the catalogue. |
| Scheduled jobs | `deploy/cron.sh` | Weekly digest check and moderators' email (daily, 08:17 UTC) and Steam/League sync (every hour). |
| Backups | `deploy/backup.sh` | A database dump every night at 03:30 UTC; the last 14 are kept. |
| Updates | `deploy/update.sh` | Deploys `main` when it changes (systemd timer, every 2 minutes). |
| Setup | `deploy/server-setup.sh`, `deploy/cloud-config.yaml` | One-time setup of a fresh server, including copying the database from Neon. |

## 1. Collect four things (about 10 minutes)

Keep them in a note for step 2. They go straight into your server, never into a chat.

1. **A GitHub token**, so the server can read the code.
   - github.com → your picture → **Settings** → **Developer settings** → **Personal access tokens**
     → **Fine-grained tokens** → **Generate new token**.
   - Name: `memcard server`. Expiration: the longest offered.
   - Repository access: **Only select repositories** → `memcard`.
   - Permissions → Repository permissions → **Contents: Read-only**. Nothing else.
   - **Generate token** and copy it.
2. **The Neon connection string**, to copy your current database over.
   - vercel.com → **Storage** → your Neon database → **Open in Neon**.
   - In Neon: **Connect** → copy the connection string (it starts with `postgresql://`).
     Pooled or not doesn't matter; the setup uses the direct connection.
3. **A Brevo API key**, for sign-up and password emails.
   - app.brevo.com → your name (top right) → **SMTP & API** → **API Keys** →
     **Generate a new API key**, name `memcard server`, then copy it.
   - Vercel stores the old key so that nobody can read it back, which is why it's a new one.
4. **Your Steam Web API key**: steamcommunity.com/dev/apikey shows it.

Optional:
- A **Riot API key**, if you want League of Legends syncing.
- The **old `BETTER_AUTH_SECRET`**, if you still have it. Leave it out and a new, stronger one is
  made; everyone then signs in once more (see "After the move").

## 2. Create the server (about 5 minutes, then 10 minutes of waiting)

1. Sign up at **hetzner.com/cloud** and add a payment method.
2. In the Cloud Console: **New project** → name it `memcard` → open it → **Add Server**:
   - **Location**: Nuremberg or Falkenstein (Germany).
   - **Image**: Ubuntu 24.04.
   - **Type**: Shared vCPU, x86 (Intel/AMD). Pick the cheapest one with **4 GB RAM**.
   - **Networking**: keep **Public IPv4** on.
   - **SSH keys**: you can skip this. Hetzner then emails you a root password for emergencies.
   - **Backups**: turn it on. It costs about 20% of the server price and keeps a daily copy of
     the whole server for 7 days.
   - **Cloud config**: open [`deploy/cloud-config.yaml`](../deploy/cloud-config.yaml), copy
     all of it and paste it in. Then put your values from step 1 between the quotes (`''`).
   - **Name**: `memcard`. Then **Create & Buy now**.
3. Wait about 10 minutes, then copy the server's **IPv4 address** from its page.
4. Open `http://<that address>` in your browser. memcard should appear with your players and
   games. Signing in won't work on this address yet; that's expected.

If it isn't there after 15 minutes: on the server's page, open **Console** (the `>_` button),
log in as `root` with the password Hetzner emailed you, and type
`tail -40 /var/log/memcard-setup.log`. The last lines say what went wrong. A screenshot is
enough for Claude to help.

## 3. Point thememcard.com at the server (5 minutes, then up to an hour)

The domain stays registered at Vercel; only where it points changes.

1. vercel.com → project **memcard** → **Settings** → **Domains**: remove `thememcard.com` and
   `www.thememcard.com` from the project. This doesn't give up the domain.
2. vercel.com → your team → **Domains** → `thememcard.com` → **DNS Records**. Add two records:
   - Name: *(empty)*, Type: **A**, Value: the server's IPv4 address.
   - Name: `www`, Type: **A**, Value: the same address.
3. **Leave every other record alone.** The MX and TXT records are what make email work
   (ImprovMX and Brevo).

Within minutes to an hour, https://thememcard.com opens from the new server. The certificate
appears by itself the first time someone visits.

## After the move

- **Everyone signs in once more**, because the sign-in secret is new. If you kept the old one,
  nobody is signed out.
- **Players who saved a personal Steam API key** in Settings enter it again, because the key was
  encrypted with the old secret. Until then their Steam sync shows an error. This also only
  applies to a new secret.
- **Unsubscribe links in emails sent before the move** stop working with a new secret. The
  emails' settings link still works.
- **Vercel**: leave the paused project as it is. It costs nothing, and it can be deleted later.
- **Neon**: keep it for a few weeks as an extra copy, then delete the database.

## Looking after the server

Security updates install by themselves. Everything else starts by itself after a reboot
(Hetzner Console → **Power** → **Reboot**). For anything more, open the server's **Console**,
log in as `root`, go to the deploy folder with `cd /opt/memcard/deploy`, and then:

| To… | Type |
|---|---|
| See what's running | `docker compose --env-file .env ps` |
| See the site's recent log | `docker compose --env-file .env logs --tail 100 web` |
| See the last deploys | `journalctl -u memcard-update --since today` |
| Deploy again now | `./update.sh --force` |
| Change a key (Brevo, Steam…) | `nano .env`, save, then `./update.sh --force` |
| List the database backups | `docker compose --env-file .env exec backup ls -l /backups` |
| Restore a backup | `docker compose --env-file .env exec backup sh -c 'PGPASSWORD=$POSTGRES_PASSWORD pg_restore --clean --if-exists -h db -U memcard -d memcard /backups/memcard-YYYY-MM-DD.dump'` |
| Renew the GitHub token when it expires | Make a new one (step 1), then `nano /root/.git-credentials` and replace the old token in the line |

The site keeps running when the GitHub token expires; only updates stop until it's renewed.

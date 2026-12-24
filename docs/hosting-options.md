# Where to host memcard (beyond Vercel Hobby)

*Researched October 2026. Prices change often: check each provider's pricing page before paying.*

## What actually costs money on Vercel

The site runs on Vercel's **Hobby** plan today. Hobby is free, but it has three catches:

1. **Non-commercial only.** No ads, subscriptions or paid features while on Hobby.
2. **One team member.** Commits by anyone else (a collaborator) don't deploy unless they are on a
   paid team. Pro is **$20 per developer seat per month**, with $20 of usage included.
3. **Hard limits, no overage.** When Hobby runs out of its monthly allowance the deployment is
   paused rather than billed.

People *using* the site (players signing up and logging games) cost nothing extra in seats. What
costs money is having more than one person deploying, making money from the site, or growing past
the free allowance.

memcard needs four things from a host:

- A Node server for Next.js 16: server actions, `next/og` share cards, and `sharp` for cover images.
- Postgres.
- Somewhere to keep uploaded avatars.
- A place to run scheduled jobs: Steam/League syncs, the weekly catalogue refresh and the email
  digest. Today Vercel starts the syncs and the digest, and GitHub Actions the catalogue refresh.

## The options

| Option | Monthly cost | Collaborators | Commercial use | Effort to move | Notes |
|---|---|---|---|---|---|
| **Vercel Hobby** (today) | €0 | 1 | No | — | Fine while it's a free, personal project and you are the only one deploying (commits are made under your name, see deploy.md). |
| **Vercel Pro** | $20 per developer | Any (paid each) | Yes | None | Simplest upgrade; usage beyond the included $20 is metered. |
| **Small VPS + Coolify** (Hetzner, OVH, Netcup…) | ~€4–8 for the server, + ~€0.50 for an IPv4 address | Unlimited | Yes | Medium: a Dockerfile and a one-time server setup | Runs everything on one box: the site, Postgres (or keep Neon), the worker for syncs and the digest, and avatars on disk. Coolify (open source, free) gives git-push deploys, HTTPS and backups from a web UI. You maintain the server (updates, backups). Hetzner raised prices in 2026, and some cheap lines are sometimes out of stock. |
| **Railway** | $5 (Hobby, includes $5 of usage); Pro $20 per seat | Hobby: you; Pro: per seat | Yes | Low–medium | Managed. Deploys the Next.js server, worker and Postgres from the repo. A card is required. A small app usually fits in about $5–10. |
| **Render** | Free tier sleeps after 15 min (30–60 s wake-up); Starter $7 per service | Team plans paid | Yes | Low–medium | The free Postgres expires after 90 days. Realistic minimum is about $7 for the web service + $7 for the worker + the database. |
| **Fly.io** | Pay as you go; a 1 GB machine is about $6 | Yes | Yes | Medium | Close to a VPS, but with managed deploys. Postgres is self-managed; newer fees exist for snapshots and cross-region traffic. |
| **Cloudflare Workers** (with the OpenNext adapter) | $5 (Workers Paid; free tier's 10 ms CPU and 3 MiB size limit are too small) | Unlimited | Yes | High | Cheapest at scale: 10 M requests included, no bandwidth charges. But it needs code changes: `sharp` doesn't run there, Postgres goes through Hyperdrive, the ISR cache needs R2/KV, and Next 16's `proxy.ts` support in the adapter was still an open issue. |
| **Netlify** | Free 300 credits (sites pause when spent); Personal $9 | Pro: unlimited members | Check terms | Medium | Credit-based billing since April 2026; Next.js support through their adapter. |

**Database:** Neon's free plan (1 GB, 100 compute hours a month per project, sleeps when idle)
works with any of these. The full catalogue uses about 170 MB. On a VPS, Postgres can run on the
same box for free instead.

## Domain

Buy the domain from **Cloudflare Registrar**. It sells at cost (a `.com` was about $10.46 a year in
2026, the same price on renewal) and includes free DNS. You can also put Cloudflare's free proxy
and CDN in front of any host above. A real domain also helps:

- Email: Brevo/Resend can verify it, so reset and verification emails stop landing in spam.
- Google: rankings are better than on a `vercel.app` address.

## Decision (November 2026)

Vercel's Hobby plan paused the site on November 7, 2026: crawlers reading the catalogue used up
its 4 h of CPU a month. Blocking those crawlers and caching game pages brought it back within the plan,
and it still runs there. The move to a **Hetzner server** (option 2 below) is prepared, with Docker
Compose and Caddy instead of Coolify, so the whole setup is one paste when the server is created.
See [deploy-server.md](deploy-server.md).

## Recommendation

1. **Now, while it's free and you're the only one deploying:** stay on Vercel Hobby. Add the domain
   (Cloudflare Registrar → add it in Vercel → Domains). Cost: about $10 a year.
2. **When others need to deploy, or the site makes money:** move to a **small VPS with Coolify**,
   with Cloudflare in front.
   - It costs about €5–8 a month in total, for any number of collaborators.
   - It also gives the scheduled worker a home, which Vercel doesn't, so Steam syncs and the weekly
     digest run on time.
   - The work needed in the repo is a production `Dockerfile` (Next.js `output: "standalone"`), a
     `docker-compose` for web + worker + Postgres, and a short guide. It's a good next task.
   - If you'd rather not run a server, use **Railway** (about $5–10 a month) instead.
3. **Cloudflare Workers** only makes sense at large traffic, and it needs real porting work first.

## Sources

- Vercel plans and Hobby limits: [Vercel pricing explained](https://livemy.app/blog/vercel-pricing), [Vercel Pro explained (2026)](https://temps.sh/blog/vercel-pricing-2026-pro-plan-explained), [Vercel pricing 2026](https://modelence.com/compare/vercel-pricing)
- Cloudflare Workers: [Workers pricing (official)](https://developers.cloudflare.com/workers/platform/pricing/), [OpenNext for Cloudflare](https://opennext.js.org/cloudflare)
- Hetzner 2026 prices: [Hetzner pricing 2026](https://agentdeals.dev/hetzner-pricing-2026), [Hetzner price increase analysis](https://findstack.com/resources/hetzner-price-increase-2026)
- Railway, Render, Fly.io: [Railway vs Render vs Fly.io](https://findstack.com/resources/railway-vs-render-vs-fly-io), [Real pricing comparison 2026](https://sota.io/blog/railway-vs-render-vs-fly-pricing-2026)
- Netlify: [Netlify pricing and limits in 2026](https://netli.fyi/blog/netlify-pricing-and-limits)
- Neon: [Neon pricing (official)](https://neon.com/pricing)
- Cloudflare Registrar: [Buy .com domains at cost](https://www.cloudflare.com/application-services/products/registrar/buy-com-domains), [.com price tracker](https://domainoffer.net/tld/com/cloudflare)

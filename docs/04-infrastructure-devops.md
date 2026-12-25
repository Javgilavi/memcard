# 04 – Infrastructure and DevOps

> Prices below are approximate and from memory as of late 2026. Check each provider's pricing page before committing.

## Recommendation

**Start on managed services; stay portable; move to our own server when the bill justifies the work.**

Two part-time developers should spend their hours on the product, not on servers. Managed hosting costs a little more per month and saves many evenings.

## Stage 1 – Alpha through public launch (0 to ~10K monthly users)

| Need | Service | Approx. cost |
|------|---------|--------------|
| Web app | Vercel Pro | $20/month per developer seat. The free Hobby plan is for non-commercial use only, so it is fine for alpha, not once we take money. |
| Database | Neon or Supabase (managed Postgres) | Free tier to start, then ~$20–25/month |
| Background worker | Railway or Fly.io (one small container) | ~$5/month |
| File storage | Cloudflare R2 | Free up to ~10 GB, no egress fees |
| DNS, CDN, DDoS protection | Cloudflare | Free |
| Email | Resend | Free up to ~3,000 emails/month |
| Error tracking | Sentry | Free tier |
| Analytics | Plausible (~€9/month) or self-hosted Umami | €0–9 |
| Domain | `.gg`, `.app` or `.com` | €12–80/year depending on the ending |
| Code, CI | GitHub (private repo, Actions) | Free within 2,000 CI minutes/month |

**Total: about €0–10/month during alpha, €30–60/month at public launch.**

## Stage 2 – Growth (10K to ~200K monthly users)

Managed bills grow with traffic. Around the point where the monthly total passes €100, move the app and worker to a server we rent:

| Need | Service | Approx. cost |
|------|---------|--------------|
| App + worker | One Hetzner cloud server (4 vCPU, 8 GB) running Docker, managed with Coolify or Kamal | ~€8–15/month |
| Database | Keep managed Postgres, or a second Hetzner server with automated backups to R2 | €20–70/month |
| Search | Meilisearch on the same server, if Postgres search becomes slow | €0 |
| Cache | Cloudflare in front for public pages | Free |

A read-heavy site like this serves hundreds of thousands of users from one modest server if public pages are cached. Letting Cloudflare cache game pages for logged-out visitors is the single biggest lever.

## Stage 3 – Scale (beyond ~200K)

Add only what measurements demand: a database read replica, pre-computed feeds, a dedicated search cluster, a second region. None of this should be designed now.

## Environments

| Environment | Purpose | Data |
|-------------|---------|------|
| **Local** | Development on our machines; Postgres in Docker | Seed script with ~500 games and fake users |
| **Preview** | One per pull request, created automatically | A separate database branch (Neon does this natively) |
| **Production** | The live site | Real data, daily backups |

We skip a permanent staging environment. Per-pull-request previews do that job with less upkeep.

## CI/CD

```mermaid
flowchart LR
    B[Branch + PR] --> CI[GitHub Actions:<br/>lint, typecheck,<br/>tests, build]
    CI --> PV[Preview deploy]
    PV --> R[Review by the<br/>other person]
    R --> MG[Merge to main]
    MG --> MIG[Run migrations]
    MIG --> PR[Production deploy]
    PR --> SM[Smoke test]
```

- **On every pull request** (`.github/workflows/ci.yml`): lint, typecheck, a check that migrations match the schema, unit and database tests, a build, and browser tests — user flows, an axe accessibility audit (WCAG 2.2 AA, light and dark) and speed budgets (server < 800 ms, largest paint < 2.5 s, JS < 650 KB, images < 250 KB). The browser tests run in four jobs at once, half of them for phones and half for desktop: public repositories get GitHub's machines for free. A preview deployment comes with hosting.
- **Also on pull requests:** CodeQL security analysis (`codeql.yml`; results are kept as a downloadable report because the Security tab needs paid GitHub Code Security on private repos), and an optional Claude review (`claude-review.yml`) that follows `.claude/agents/code-reviewer.md` once an `ANTHROPIC_API_KEY` secret is added. Mention `@claude` in a comment to ask it something (`claude.yml`).
- **Nightly** (`nightly.yml`): live Steam/SteamSpy discovery into a fresh database (catches Steam changing its endpoints) and a dependency vulnerability audit. **Weekly:** Dependabot opens grouped update PRs (`.github/dependabot.yml`).
- **On merge to `main`:** database migrations, then production deploy, then an automated smoke test (home page, a game page, sign-in).
- **Migrations are forward-only and backward-compatible.** Add a column in one release, use it in the next, remove the old one in a third. This allows rollback without data loss.
- **Rollback:** redeploy the previous build — one click on Vercel, one command with Kamal.
- **Note:** enforced branch protection on private repos needs a paid GitHub plan. Until then "no direct pushes to `main`" is an agreement between us.

## Testing

| Kind | Tool | What it covers |
|------|------|----------------|
| Unit | Vitest | `packages/core` rules: permissions, rating maths, feed queries |
| Integration | Vitest + a real Postgres in Docker | Database queries and migrations |
| End-to-end | Playwright | User flows (sign up, search, log, review, follow, queue, avatars, browse, connected accounts) on phone and desktop |
| Accessibility | Playwright + axe-core | WCAG 2.2 A/AA rules on key pages, light and dark; nothing scrolls sideways at 320 pixels, not even with names that have no spaces; the keyboard never stops behind the fixed bars, and high contrast keeps what fills say; genre colour contrast is also unit-tested |
| Performance | Playwright | Speed budgets per page (`e2e/performance.spec.ts`) |
| Live sources | Nightly workflow | Steam discovery still returns games with covers |

Aim for thorough tests on `core` and a handful of end-to-end flows. Do not chase a coverage number.

## How we release

- **Continuous deployment.** Every merge to `main` goes live. No release branches.
- **Feature flags** (a simple table or environment variables) hide unfinished work, so large features merge in small pieces.
- **Named releases** (Alpha, Beta, 1.0 — see [05](05-roadmap-releases.md)) are milestones: a set of flags turned on, a git tag, and a changelog entry. They are not separate deployments.
- **Changelog** published on the site. It doubles as marketing and as proof the project is alive.

## Operations

| Concern | Approach |
|---------|----------|
| Backups | Neon's point-in-time recovery, plus a daily copy of what players made to a private Vercel Blob store, kept a month ([deploy.md](deploy.md), "Backups"). An own server makes a nightly `pg_dump`. A test restores one on every change. |
| Monitoring | Sentry for errors; an uptime check (Better Stack or UptimeRobot, free tier) that emails both of us |
| Logs | The host's built-in logs are enough at first |
| Secrets | Host environment settings; a shared password manager between us; nothing in git |
| Access | Both of us are owners on every account (domain, hosting, database, payments). No single point of failure. |
| Cost alerts | Spending limits and billing alerts set on Vercel and the database from day one |

## Mobile delivery

1. **v1: PWA.** Installable from the browser, home-screen icon, works on iOS and Android, no store fees or review.
2. **Later: native app with Expo (React Native)**, sharing `packages/core` types and the REST API. Requires an Apple Developer account ($99/year) and Google Play ($25 once). Store builds and updates through Expo's EAS service.

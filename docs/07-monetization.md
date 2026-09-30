# 07 – Monetization

## Position

**Logging, reviewing and following are free, forever.** The free product must be good enough that people recommend it. Paid tiers add depth and personalisation; they never take away something a free user already had.

This is Letterboxd's model (free with ads, Pro $19/year, Patron $49/year) and Backloggd's ($3/month backer tier), and it is what this audience accepts.

## When

Not before **5,000 monthly active users and stable retention** (release R4). At 1,000 users and a 0.5% conversion rate, a paid tier earns about €100 a year and costs several weeks to build. Growth is worth more than that.

## Tiers

| | Free | Supporter — about €20/year or €2.50/month | Patron — about €50/year |
|---|------|------|------|
| Log, rate, review, diary, shelves, follow, feed | ✔ | ✔ | ✔ |
| Imports | ✔ | ✔ | ✔ |
| Ads | None at launch; maybe light ads later | Never | Never |
| Advanced stats, all-time and per-year | — | ✔ | ✔ |
| Year in review | Basic | Full, shareable | Full, shareable |
| Profile customisation: themes, pinned review, custom cover art | — | ✔ | ✔ |
| Advanced filters, e.g. "queue games under 10 hours I own on Switch" | — | ✔ | ✔ |
| AI features: play-next picker, natural-language search | Small monthly allowance | Generous allowance | Generous allowance |
| Higher API limits | — | ✔ | ✔ |
| Badge | — | Supporter | Patron |
| Name on the supporters page, early access to betas | — | — | ✔ |

Prices are a starting point. Test them.

## Other income, in order of fit

1. **Affiliate links** on game pages ("Buy on…"). Several PC stores run affiliate programmes. Low effort, fits the product, must be clearly labelled.
2. **Sponsorship by indie publishers**: a clearly marked featured game or shelf. Only with a real audience.
3. **Display ads** for logged-out visitors and free users. Meaningful only with large traffic, and they cost design quality and need a consent banner. Last resort.

**Never:** selling user data, or paywalling a user's own history.

## How to build it

### The key design choice: entitlements

The app never asks "is this user subscribed on Stripe?". It asks `can(user, "stats.advanced")`.

```
payments provider ──webhook──▶ subscriptions table ──▶ entitlements table ──▶ can(user, feature)
app store purchase ─webhook──▶        "                       "
manual grant (gift, staff) ──────────────────────────▶        "
```

- `subscriptions`: provider, provider IDs, plan, status, current period end.
- `entitlements`: user, feature key, source, expiry.
- Adding a new payment channel (app stores, gift codes, promotions) means adding a new source of entitlements. The rest of the code does not change.

### Provider

Two sound options:

| | **Merchant of record** (Paddle, Lemon Squeezy, Polar) | **Stripe Billing** |
|---|---|---|
| Who handles VAT and sales tax across countries | They do | We do (Stripe Tax helps, we still file) |
| Fees | Roughly 5% + a fixed fee per sale | Roughly 1.5–3% + a fixed fee, plus tax tooling |
| Setup | Simpler | More control, more work |

**Recommendation: start with a merchant of record.** Selling a €20 subscription to consumers in dozens of countries creates tax obligations in each. Paying a couple of extra percent to have someone else be the seller is the right trade for two people. Move to Stripe if volume makes the fee difference matter.

Either way the flow is the same: hosted checkout page → webhook updates our tables → hosted customer portal for cancelling and changing card. We build no card forms and store no card data.

### Mobile

Apple and Google require their own in-app purchase system for digital subscriptions bought inside an app, and take 15% (small-business rate) to 30%. When the native app arrives, use **RevenueCat** to handle both stores and send webhooks into the same entitlements table. A user who subscribed on the web is simply recognised as a supporter in the app.

### Before taking the first euro

- A legal person or company must be the seller. Decide who, and how we split income and costs — see [10](10-risks-legal.md).
- Terms of sale, refund policy, and the EU 14-day withdrawal right handled correctly.
- IGDB commercial terms confirmed.
- Cancelling must be as easy as subscribing.

## Cost side

Keep a simple monthly sheet: hosting, domain, email, AI usage, payment fees. The AI features are the only cost that scales per user, so they carry per-user limits from their first day — see [08](08-ai-and-mcp.md).

# 08 – AI and MCP

Nothing here is in v1. It is planned now so the architecture in [03](03-architecture.md) leaves room for it, and because it is one of the few areas where no incumbent has moved.

## Rule

AI is used where it helps someone **decide or find**, never to write in their place. Reviews are written by people; that is the value of the site. No AI-generated reviews, no AI "summaries" replacing what users wrote without linking to them.

## Features, by value for effort

| # | Feature | What the user sees | How it works | Effort |
|---|---------|-------------------|--------------|--------|
| 1 | **Similar games** (built, without a model) | "Games like…" on every game page, a page of its own for the best known, and "Picked for you" | The labels and genres two games share, weighted by how much each says about a game (`core/similar.ts`). Free, instant, and the reason can be shown. Embeddings of the descriptions in `pgvector` could come later for games with few labels. | None |
| 2 | **What should I play next** | Pick from *my Queue* given time available, mood and platform | Filter the Queue in SQL, then a small model ranks the shortlist and explains each pick in one line | Medium |
| 3 | **Natural-language search** | "short co-op puzzle games on Switch from the last five years" | A model turns the sentence into our structured filters (validated with Zod); the database runs the query | Medium |
| 4 | **Taste profile** | A short description of what you tend to like, on your stats page | A monthly batch job over a user's ratings | Low |
| 5 | **Spoiler and abuse checks** | Fewer unmarked spoilers and less moderation work | A small model flags new reviews for the moderation queue; a person decides | Low |
| 6 | **"What people say"** | Three recurring themes across a game's reviews, each linking to the reviews behind it | Batch job per game when enough reviews exist; cached | Medium |

Start with 1 and 2. Feature 1 is cheap and improves every page. Feature 2 solves a real problem competitors ignore.

## Implementation

- **One module.** `packages/ai` wraps the provider. The rest of the code calls `rankQueue(...)` or `parseSearch(...)` and does not know which model answered.
- **Provider and models.** Anthropic's Claude API. Use the smallest model that does the job: Claude Haiku 4.5 for classification, parsing and ranking; Claude Sonnet 5.5 where output quality is visible to the user, such as the taste profile. Model IDs live in configuration so they can change without a code change.
- **Embeddings** come from a dedicated embeddings provider (Anthropic does not offer an embeddings model; Voyage AI is the usual pairing) and are stored in Postgres with `pgvector`. No separate vector database.
- **Structured output.** Every model response is parsed against a Zod schema. Invalid output is retried once, then the feature falls back to the non-AI behaviour.
- **Never on the critical path.** If the provider is down, the site works; the AI feature shows a plain alternative.
- **User text is untrusted.** Reviews passed to a model are data, not instructions. Models in these features get no tools and no write access.

## Cost control

This is the only part of the product whose cost grows with each use.

- Per-user monthly allowances, enforced in `core`, higher for supporters ([07](07-monetization.md)).
- Do the cheap work in SQL first so the model sees a shortlist of 20 games, not a library of 800.
- Cache: similar games and "what people say" are computed once per game, not per visit.
- Use prompt caching for the fixed part of each prompt and the batch API for offline jobs; both reduce cost substantially.
- Log tokens and cost per feature; set a hard monthly budget with an alert.
- Check current prices on the provider's pricing page when we get here. They change often, and this document deliberately quotes none.

## MCP server

[Model Context Protocol](https://modelcontextprotocol.io) is an open standard that lets AI assistants (Claude, ChatGPT, IDE assistants and others) use external tools. An MCP server for Memcard lets a user connect their account to their assistant and say:

> "I have two hours tonight and I'm tired. What from my queue should I play?"
> "Log that I finished Hades on Switch yesterday, four and a half blocks."
> "What did my friends think of the new Zelda?"

### Why it suits us

- It is cheap: the tools are the same `core` functions the website calls, with the same Zod schemas.
- The user's own assistant does the reasoning, on the user's own subscription. It costs us nothing per request.
- It is a concrete differentiator for the technical early adopters we want first.

### Tools

| Tool | Access | Purpose |
|------|--------|---------|
| `search_games` | Public | Find games by title or filters |
| `get_game` | Public | Details, average rating, top reviews |
| `get_my_library` | Read | Statuses, Queue, saves, ratings |
| `suggest_games` | Read | Games picked for me, each with the game of mine it's like |
| `get_my_stats` | Read | Totals by year, platform, genre |
| `get_friends_activity` | Read | What people I follow have played and rated |
| `log_save` | Write | Record a playthrough with rating and dates |
| `add_session` | Write | Add a diary entry to a save |
| `set_status` | Write | Move a game to Queue, Playing, Finished, Dropped |
| `add_to_shelf` | Write | Add a game to one of my shelves |

### How it is built

- A **remote** MCP server (Streamable HTTP transport) served from the same app at `/mcp`, built with the official TypeScript SDK.
- **OAuth** sign-in, so the user authorises their assistant without sharing a password, with separate read and write scopes.
- Same rate limits and permission checks as the REST API, because it goes through `core`.
- Ship read-only tools first. Add write tools once OAuth and scopes are solid.
- Treat every tool as a public API: review text returned to an assistant may contain text written to manipulate it, so write tools must stay narrow, and nothing destructive (deleting an account, bulk deletes) is exposed.

### Order

1. Public REST API with personal tokens (R5)
2. MCP, read-only
3. OAuth and write tools
4. Submit to the public MCP directories

# Contributing

How the code is organised, the rules we keep, and how to add a feature from database to screen.
Setup is in the [README](README.md#running-it-locally).

## The one rule

**Business rules live in `packages/core`. Everything else calls them.**

Pages, server actions, API routes, the worker and (later) the MCP server never query the
database directly. They call a function such as `logSave(db, userId, input)` or
`browseGames(db, filters)`. Validation, permissions and side effects (like recomputing a game's
stats) happen there, once, with tests. See [docs/03-architecture.md](docs/03-architecture.md).

## Where things go

```
packages/
  db/          schema.ts (tables), drizzle/ (migrations), testing.ts (test helpers)
  core/src/    one module per area: games, browse, saves, library, playtime, profiles,
               follows, feed, stats, avatars, stores, genres, validation, errors
  catalogue/   GameProvider interface, IGDB, Steam discovery and seed providers,
               importer (store.ts), seed/games.json + its README
  integrations/ players' accounts elsewhere: Steam sign-in (OpenID), Steam Web API,
               Riot API, secret encryption, and the sync that feeds core/playtime.ts
apps/
  web/src/
    app/           routes. Each folder: page.tsx, and actions.ts for its server actions
    components/
      ui/          primitives with no domain knowledge: buttons, fields, toast, tabs,
                   empty states, transitions, skeletons
      layout/      header, logo, search box, navigation
      game/        game cards, rows, browse grid, rating, status picker, store links
      save/        save form and dialog, sessions, review and activity cards
      profile/     avatar and picker, follow button, people list, diary, stats charts
      auth/        sign-in / sign-up form
    lib/           server helpers: auth, session, media storage, i18n, formatting
    content/       updates.ts: the changelog and roadmap (add an entry with each feature)
    messages/      en.json — every interface string
  worker/src/      scheduled jobs
```

A component goes in the folder of the thing it shows, not the page that uses it.

## Conventions

- **TypeScript, strict.** No `any`. `noUncheckedIndexedAccess` is on, so handle the `undefined`.
- **Validation with Zod in core.** Inputs are parsed at the core boundary with `parse(schema, input)`,
  which throws a `CoreError` with per-field messages. Apps don't re-validate.
- **Expected failures are `CoreError`s** (`not_found`, `forbidden`, `invalid`, `conflict`).
  Actions turn them into form state with `toFormState`. Anything else is a bug and reaches the
  error page.
- **Forms use `useForm`** (`components/ui/use-form.ts`), not React's `useActionState`: React empties
  a form after every send, also when it failed. Give a form for longer texts a name and it keeps a
  draft until the server has it. Lint enforces it.
- **Buttons use `useSend`** (`components/ui/use-send.ts`), not React's `useTransition`, and a form
  that's only its button is an `ActionForm`: without a connection, React's own replace the whole page
  with an error. These say so and put things back. Lint enforces the first.
- **Every server action checks the user** with `requireViewer()` first. Actions are public HTTP
  endpoints, whatever the UI shows.
- **Client components never import `@memcard/core`'s main entry** — it pulls in the database.
  Use type-only imports (`import type { … } from "@memcard/core"`) or the pure entry points:
  `@memcard/core/ratings`, `@memcard/core/avatars`, `@memcard/core/stores`, `@memcard/core/genres`,
  `@memcard/core/import-choices`, `@memcard/core/release-dates`.
- **All interface text goes through `t("key")`** from `lib/i18n.ts`, with the string in
  `messages/en.json`. Keys are type-checked.
- **Design tokens, not raw colours.** Use `bg-paper`, `text-ink-muted`, `bg-signal` and so on
  (defined in `app/globals.css`). The brand rules are in [docs/09](docs/09-brand-design.md).
- **Motion is short and optional.** Header and phone tabs share one elastic underline (two animatable
  edges, `--tab-l`/`--tab-r`) that moves on click (`layout/header-tabs.tsx`, `layout/use-active-tab.ts`); slow pages (> 300 ms) add a
  quiet loading line inside the header (`layout/navigation-progress.tsx`), which must stay inside
  the header or page transitions cover it. Anything fixed on screen (header, phone tab bar) needs a
  `view-transition-name` *and* a pinned rule in `globals.css`, or the incoming page is drawn over it. Pages fade in (`components/ui/transitions.tsx`) — the old page
  is hidden at once rather than crossfaded, which looked like a glitch. Only the card you click
  morphs into the game page (`game/morph-link.tsx` names it on click); never name every card, or
  all shared covers fly between pages at once. Links that switch a tab or filter in place pass
  `transitionTypes={TAB_TRANSITION}`, and grids that change in place stay mounted (stable keys).
  Every animation turns off under `prefers-reduced-motion`.
- **Covers go through `CoverImage`** with a `sizes` that matches how big they're shown; pass
  `eager` for cards visible on first paint. This cut cover downloads by ~90%, and unlike
  `next/image` it costs nothing on Vercel (lint enforces it).
- **Accessible by default.** Real buttons and links, labels on inputs, `aria-*` where state
  isn't visible, never colour alone. Charts have a table view. An `Avatar` beside its player's
  name says nothing; one that stands alone is `named`.
- **Comments explain why**, not what. Keep them short.
- **Formatting and lint:** `pnpm format` before committing. CI fails on lint errors.

## Adding a feature, end to end

Example: letting people "like" a review.

1. **Schema.** Add the table to `packages/db/src/schema.ts`, then `pnpm db:generate` to write a
   migration and `pnpm db:migrate && pnpm db:migrate:test` to apply it. Migrations are
   forward-only; never edit one that has been merged.
2. **Core.** Add `packages/core/src/likes.ts` with `likeReview`, `unlikeReview`, `countLikes`.
   Validate inputs, check permissions, export it from `src/index.ts`.
3. **Core tests.** Add `packages/core/test/likes.test.ts` against the real test database
   (`createTestDb`, `insertUser`, `insertGame`). Cover the rules, especially who may do what.
4. **Action.** In the route's `actions.ts` (`"use server"`), call `requireViewer()`, then core,
   then `revalidatePath` for pages that show the data.
5. **UI.** A component in the right `components/` folder, strings in `messages/en.json`. For
   instant feedback use `useOptimistic` plus a toast, as `FollowButton` does.
6. **End-to-end test.** Add or extend a spec in `apps/web/e2e/` for the user-visible flow. Use
   the helpers in `e2e/helpers.ts`. Wait for a confirmation (a toast or navigation), not a timer.
7. **Docs.** If it changes the plan or architecture, update the relevant file in `docs/` in the
   same pull request, and tick the task in [docs/06-tasks.md](docs/06-tasks.md).

## Before you open a pull request

```bash
pnpm format && pnpm lint && pnpm typecheck && pnpm test
pnpm build && pnpm e2e
```

On Windows, see [docs/windows.md](docs/windows.md) (WSL2 recommended). Line endings are LF everywhere
(`.gitattributes`); don't commit CRLF files.

CI runs the same steps, plus a migrations-match-schema check; `pnpm e2e` includes the accessibility
audit and speed budgets. Keep pull requests small and focused; the other person reviews and merges.

Using Claude Code? `CLAUDE.md` has the short rules, and `.claude/agents/` has a `code-reviewer`,
`release-checker`, `catalogue-curator` and `integration-doctor` you can ask for by name.

## Adding games to the seed catalogue

See [packages/catalogue/seed/README.md](packages/catalogue/seed/README.md).

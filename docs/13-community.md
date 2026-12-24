# Community discussions

## Scope and flow

`/community` is a public stream of game discussions. Each thread belongs to one catalogue game and has a kind (debate, question, guide, discovery) and a topic. Visitors can read and search. Signed-in users can publish, reply, follow threads, bookmark them and report content. Question authors can accept an answer. Readers can mark another author's guide helpful. A reply notifies the thread's followers; accepting an answer notifies its author. Profiles and game pages surface recent threads, and the home page links to the stream.

Threads and replies can be marked as spoilers. Lists mask spoiler titles, and the detail page covers marked bodies. Authors can edit or delete their own posts. Admins can review reports and hide reported content or lock a thread. The same moderation page also lists reports of comments on reviews (`core/comments.ts`, migration 0015), with the same reasons; it shows the comment as it read when reported and as it reads now, with what the reporter adds, and hiding one closes all its reports, as with discussions and replies. Moderators can add a note for the writer (they must when it's illegal), and whoever reported it hears what was decided (docs/03, "Reports and blocking"). Each row links to its writer's record, where moderators see every decision about them and can suspend the account; appeals wait at the top of the page (docs/03, "Decisions, suspensions and appeals"). Publishing is limited to five new threads and thirty replies per account per hour.

## Architecture

- `packages/db/src/schema.ts` and migration `0011_military_omega_red.sql` add community tables without changing existing data.
- `packages/core/src/community.ts` owns validation, queries, permissions, notifications and moderation.
- `apps/web/src/app/community` contains pages and server actions. `apps/web/src/components/community` contains the editor, cards and catalogue picker. `community.css` uses the existing Memcard color and typography tokens.
- `communityAvailable()` hides community routes and navigation on Vercel preview deployments, matching the daily feature's deployment guard. Production needs migration 0011 applied before this code is deployed.

## Local testing

Run `pnpm db:migrate && pnpm db:migrate:test`, then `pnpm dev`. Open `/community`; creating content uses the normal account flow. Run `pnpm test`, `pnpm typecheck`, `pnpm lint` and `pnpm build` before shipping. Integration coverage is in `packages/core/test/community.test.ts`.

The first version stores text only and uses the existing catalogue cover for game context. Rich text or post attachments can be added later without changing the thread/game relationship.

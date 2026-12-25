import type { DbOrTx } from "@memcard/db";
import { connectedAccounts, follows, libraryEntries, saves } from "@memcard/db/schema";
import { sql } from "drizzle-orm";
import { utcDay } from "./daily.ts";
import { type GameSummary, getGamesInOrder } from "./games.ts";
import { surelyOut } from "./release-dates.ts";
import {
  type AlikeOption,
  compareWith,
  getLikeness,
  type KnownGame,
  listKnownGames,
} from "./similar.ts";

/**
 * What a new player does first. An empty diary has nothing to show, to suggest from or to compare
 * with anyone, and logging the past one game at a time takes an evening: they say which well-known
 * games they've played, all at once, and rate them (to-rate.ts).
 */

/** With this many games rated there's enough to suggest others, and to compare tastes. */
export const ENOUGH_GAMES = 5;

export interface FirstSteps {
  /** Games they have, counted up to ENOUGH_GAMES. */
  games: number;
  /** Games they've rated, up to the same. */
  rated: number;
  following: boolean;
  /** A Steam or League of Legends account brings its games by itself. Not everyone has one. */
  connected: boolean;
  /** Games are waiting in their queue, or paused, to choose what to play next from. */
  queue: boolean;
}

/** How far a player has got with the first steps. */
export async function getFirstSteps(db: DbOrTx, userId: string): Promise<FirstSteps> {
  const [steps] = await db.execute<{ [Step in keyof FirstSteps]: FirstSteps[Step] }>(sql`
    select
      (select count(*)::int from (
        select game_id from ${libraryEntries} where user_id = ${userId}
        union select game_id from ${saves} where user_id = ${userId}
        limit ${ENOUGH_GAMES}) theirs) as games,
      (select count(*)::int from (
        select distinct game_id from ${saves} where user_id = ${userId} and rating is not null
        limit ${ENOUGH_GAMES}) rated) as rated,
      exists (select 1 from ${follows} where follower_id = ${userId}) as following,
      exists (select 1 from ${connectedAccounts} where user_id = ${userId}) as connected,
      exists (select 1 from ${libraryEntries}
               where user_id = ${userId} and status in ('queued', 'paused')) as queue`);
  return steps as FirstSteps;
}

/** Whether they've done the ones that anyone can do. */
export const doneFirstSteps = ({
  games,
  rated,
  following,
}: Pick<FirstSteps, "games" | "rated" | "following">) =>
  games >= ENOUGH_GAMES && rated >= ENOUGH_GAMES && following;

/** How far down the best-known games the varied ones are looked for, for each one that's shown. */
const DEPTH = 12;
/** What each time a kind of game or a studio was already chosen takes from the next one like it. */
const SAME_KIND = 0.03;
const SAME_STUDIO = 0.06;
/** The latest games they chose say what else to show. More of them would even out. */
const LIKE_THESE = 12;

/** Well-known games of every kind, best known first: of two, the one less like those before it. */
function varied(games: KnownGame[], limit: number) {
  const left = games.slice(0, limit * DEPTH);
  const seen = new Map<string, number>();
  const times = (kinds: string[]) =>
    kinds.reduce((sum, kind) => sum + (seen.get(kind) ?? 0), 0) / Math.max(kinds.length, 1);
  const chosen: KnownGame[] = [];
  while (chosen.length < limit && left.length > 0) {
    let best = 0;
    let most = Number.NEGATIVE_INFINITY;
    for (const [place, { known, traits, developers }] of left.entries()) {
      const worth = known - SAME_KIND * times(traits) - SAME_STUDIO * times(developers);
      if (worth > most) [best, most] = [place, worth];
    }
    for (const game of left.splice(best, 1)) {
      chosen.push(game);
      for (const kind of [...game.traits, ...game.developers])
        seen.set(kind, (seen.get(kind) ?? 0) + 1);
    }
  }
  return chosen;
}

export interface StarterOptions extends AlikeOption {
  /** The best-known games, for callers that keep them. */
  known?: KnownGame[] | Promise<KnownGame[]>;
  /** Games they've just said they played: half of the next ones are like those. */
  chosen?: string[];
  /** Games they've been shown. */
  shown?: string[];
  limit?: number;
}

/**
 * Well-known games that are out, for a player to say which ones they've played: of every kind, so
 * that anyone finds some of theirs, and none that they have already, in any edition.
 */
export async function listStarters(
  db: DbOrTx,
  userId: string,
  { chosen = [], shown = [], limit = 30, ...kept }: StarterOptions = {},
): Promise<GameSummary[]> {
  const [known, theirs, liked] = await Promise.all([
    kept.known ?? listKnownGames(db),
    db.execute<{ family: string }>(sql`
      select distinct coalesce(g.parent_game_id, g.id) as family from games g where g.id in (
        select game_id from ${libraryEntries} where user_id = ${userId}
        union all select game_id from ${saves} where user_id = ${userId})`),
    getLikeness(db, chosen.slice(-LIKE_THESE)),
  ]);
  const byId = new Map(known.map((game) => [game.id, game]));
  const out = new Set([
    ...theirs.map(({ family }) => family),
    ...liked.map(({ family }) => family),
    ...[...shown, ...chosen].map((id) => byId.get(id)?.family ?? id),
  ]);
  /** A few more than asked for: some may not be out yet. */
  const some = limit + Math.ceil(limit / 3);

  const matches = new Map<string, number>();
  if (liked.length > 0) {
    const find = (await kept.findAlike) ?? compareWith(known);
    for (const game of liked)
      for (const { id, match } of find(game)) matches.set(id, (matches.get(id) ?? 0) + match);
  }
  const alike = [...matches]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .flatMap(([id]) => byId.get(id) ?? []);
  const others = varied(
    known.filter(({ family }) => !out.has(family)),
    some,
  );

  const ids: string[] = [];
  const add = (game: KnownGame | undefined) => {
    if (!game || out.has(game.family) || ids.length >= some) return;
    out.add(game.family);
    ids.push(game.id);
  };
  for (let place = 0; place < Math.max(alike.length, others.length); place++) {
    add(alike[place]);
    add(others[place]);
  }
  const today = utcDay();
  return (await getGamesInOrder(db, ids))
    .filter(({ firstReleasedOn }) => !firstReleasedOn || surelyOut(firstReleasedOn, today))
    .slice(0, limit);
}

import type { DbOrTx } from "@memcard/db";
import { follows, games, gameTags, libraryEntries, saves, tags, users } from "@memcard/db/schema";
import { and, eq, inArray, ne, type SQL, sql } from "drizzle-orm";
import { listed } from "./browse.ts";
import { lastRatings } from "./compare.ts";
import { type GameSummary, getGamesByIds } from "./games.ts";
import type { PersonBrief } from "./people.ts";
import { notBlocked, type SafetyOptions } from "./safety.ts";
import { isNewTo } from "./suggestions.ts";
import type { LibraryStatus } from "./validation.ts";

/**
 * "What can we play together?": the games a few players have and can play with each other. All of
 * it can be read on their profiles already. What someone only owns on Steam can't, so it stays out.
 */

/** The ways to play with others, as the catalogue's labels name them. */
export const WAYS_TO_PLAY = ["co-op", "online-multiplayer", "split-screen", "pvp"] as const;
export type WayToPlay = (typeof WAYS_TO_PLAY)[number];

export const isWayToPlay = (value: unknown): value is WayToPlay =>
  (WAYS_TO_PLAY as readonly unknown[]).includes(value);

/** How many can join a player: eight in all. */
export const MAX_COMPANIONS = 7;

/** What a player has a game on, and thinks of it. */
export interface PlayerOnGame {
  /** Null when they've only logged it. "wishlist" means they don't have it, and would like to. */
  status: LibraryStatus | null;
  /** Their last rating of it, from 1 to 10. */
  rating: number | null;
}

export interface GameTogether {
  game: GameSummary;
  ways: WayToPlay[];
  /** The players who know the game, by their id. */
  players: Map<string, PlayerOnGame>;
  /** The one who doesn't have it, when the others do. */
  missing: string | null;
}

export interface GamesTogether {
  /** Every one of the players has them. */
  all: GameTogether[];
  /** All but one of them do. */
  almost: GameTogether[];
}

/** What players have each game on, a row each. Null for games they only logged. */
const known = (who: SQL) => sql`(
  select user_id, game_id, status::text as status from ${libraryEntries} where user_id in (${who})
  union all
  select distinct s.user_id, s.game_id, null from ${saves} s
   where s.user_id in (${who}) and not exists (
     select 1 from ${libraryEntries} e where e.user_id = s.user_id and e.game_id = s.game_id))`;

/** Whether a player has the game, and doesn't only want it. The same, for a query with `known` as `k`. */
export const hasIt = (player: PlayerOnGame | undefined) =>
  player !== undefined && player.status !== "wishlist";
const has = sql.raw("k.status is distinct from 'wishlist'");

/** A game's ways to play with others (null without any), for a query that selects from `games`. */
const waysOf = sql`(
  select array_agg(t.slug::text) from ${gameTags} gt join ${tags} t on t.id = gt.tag_id
   where gt.game_id = ${games.id} and ${inArray(sql`t.slug`, [...WAYS_TO_PLAY])})`;

const list = (ids: string[]) => sql`select unnest(${sql.param(ids)}::text[])`;

/** Someone to play with, and how many games both could play together. */
export interface Companion extends PersonBrief {
  games: number;
}

/** The people a player follows, the ones they could play the most games with first. */
export async function listCompanions(
  db: DbOrTx,
  userId: string,
  { limit = 40, safety }: { limit?: number } & SafetyOptions = {},
): Promise<Companion[]> {
  const theirs = and(eq(follows.followerId, userId), notBlocked(userId, users.id, { safety }));
  const rows = await db.execute<Companion & Record<string, unknown>>(sql`
    with friends as (
      select ${users.id} as id, ${users.handle} as handle, ${users.name} as name, ${users.image} as image
        from ${follows} join ${users} on ${users.id} = ${follows.followedId} where ${theirs}
    ), mine as (
      select ${games.id} as id from ${known(sql`${userId}`)} k join ${games} on ${games.id} = k.game_id
       where ${has} and ${listed} and ${waysOf} is not null
    ), together as (
      select k.user_id, count(*)::int as games
        from ${known(sql`select id from friends`)} k join mine on mine.id = k.game_id
       where ${has} group by k.user_id
    )
    select friends.*, coalesce(together.games, 0) as games
      from friends left join together on together.user_id = friends.id
     order by games desc, lower(friends.name), friends.id limit ${limit}`);
  return [...rows];
}

/** Players by their handles, in that order, as a link that was sent around names them. Never the viewer. */
export async function findCompanions(
  db: DbOrTx,
  viewerId: string | null,
  handles: string[],
  { safety }: SafetyOptions = {},
): Promise<PersonBrief[]> {
  // One more than fit: the viewer may be among them.
  const wanted = [...new Set(handles.map((handle) => handle.toLowerCase()))].slice(
    0,
    MAX_COMPANIONS + 1,
  );
  if (wanted.length === 0) return [];
  const found = await db
    .select({ id: users.id, handle: users.handle, name: users.name, image: users.image })
    .from(users)
    .where(
      and(
        inArray(users.handle, wanted),
        viewerId ? ne(users.id, viewerId) : undefined,
        notBlocked(viewerId, users.id, { safety }),
      ),
    );
  const byHandle = new Map(found.map((person) => [person.handle, person]));
  return wanted.flatMap((handle) => byHandle.get(handle) ?? []).slice(0, MAX_COMPANIONS);
}

/** Whether a game can be played with others at all. */
export async function hasWayToPlay(db: DbOrTx, gameId: string) {
  const [game] = await db
    .select({ playable: sql<boolean>`${waysOf} is not null` })
    .from(games)
    .where(eq(games.id, gameId));
  return game?.playable ?? false;
}

/** How many games each of these players has that can be played with others, by their id. */
export async function countGamesToPlay(
  db: DbOrTx,
  userIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map(userIds.map((id) => [id, 0]));
  if (userIds.length === 0) return counts;
  const rows = await db.execute<{ id: string; games: number }>(sql`
    select k.user_id as id, count(*)::int as games
      from ${known(list(userIds))} k join ${games} on ${games.id} = k.game_id
     where ${has} and ${listed} and ${waysOf} is not null group by k.user_id`);
  for (const row of rows) counts.set(row.id, row.games);
  return counts;
}

/**
 * The games these players could play together: the ones all of them have, and the ones all but one
 * do. First what nobody gave up on, then what most of them are playing or still want to, then what
 * they liked best, then the best known. With `way`, only what can be played like that. For one
 * player, theirs to play with others.
 */
export async function listGamesTogether(
  db: DbOrTx,
  userIds: string[],
  { way, limit = 48 }: { way?: WayToPlay; limit?: number } = {},
): Promise<GamesTogether> {
  const everyone = [...new Set(userIds)];
  if (everyone.length === 0) return { all: [], almost: [] };
  const rows = await db.execute<{
    id: string;
    ways: WayToPlay[];
    players: Record<string, PlayerOnGame>;
  }>(sql`
    with shared as (
      select k.game_id, count(*) filter (where ${has})::int as owners,
             count(*) filter (where k.status = 'dropped') as dropped,
             count(*) filter (where k.status in ('playing', 'paused', 'queued', 'wishlist')) as eager,
             avg(last.rating) as liked,
             json_object_agg(k.user_id, json_build_object('status', k.status, 'rating', last.rating)) as players
        from ${known(list(everyone))} k
        left join ${lastRatings(everyone)} last on last.user_id = k.user_id and last.game_id = k.game_id
       group by k.game_id
    ), playable as (
      select shared.*, ways,
             row_number() over (partition by owners order by dropped, eager desc,
               liked desc nulls last, ${games.popularity} desc, ${games.id}) as place
        from shared join ${games} on ${games.id} = shared.game_id cross join lateral ${waysOf} w(ways)
       where owners >= ${everyone.length - 1} and ${listed}
         and ${way ? sql`${way} = any(ways)` : sql`ways is not null`}
    )
    select game_id as id, ways, players from playable where place <= ${limit}
     order by owners desc, place`);
  const cards = new Map(
    (
      await getGamesByIds(
        db,
        rows.map((row) => row.id),
      )
    ).map((game) => [game.id, game]),
  );
  const together = rows.flatMap(({ id, ways, players }): GameTogether[] => {
    const game = cards.get(id);
    if (!game) return [];
    const missing = everyone.find((user) => !hasIt(players[user]));
    return [
      {
        game,
        ways: WAYS_TO_PLAY.filter((name) => ways.includes(name)),
        players: new Map(Object.entries(players)),
        missing: missing ?? null,
      },
    ];
  });
  return {
    all: together.filter((row) => row.missing === null),
    almost: together.filter((row) => row.missing !== null),
  };
}

/** Which of these games would be new to every one of the players, in any edition. */
export async function listNewToAll(
  db: DbOrTx,
  viewerId: string,
  others: string[],
  gameIds: string[],
  { safety }: SafetyOptions = {},
): Promise<Set<string>> {
  if (gameIds.length === 0) return new Set();
  const rows = await db
    .select({ id: games.id })
    .from(games)
    .where(
      and(
        inArray(games.id, gameIds),
        isNewTo(viewerId, { safety }),
        // What the others said isn't for them is theirs to know.
        ...others.map((id) => isNewTo(id, { safety: false })),
      ),
    );
  return new Set(rows.map(({ id }) => id));
}

import type { DbOrTx } from "@memcard/db";
import { follows, games, libraryEntries, saves, users } from "@memcard/db/schema";
import { and, desc, eq, type SQL, sql } from "drizzle-orm";
import { listed } from "./browse.ts";
import { type GameSummary, getGamesByIds, presentable, summaryColumns } from "./games.ts";
import type { PersonBrief } from "./people.ts";
import { notBlocked, type SafetyOptions } from "./safety.ts";
import { isNewTo, LOVED } from "./suggestions.ts";

/**
 * How alike two players' tastes are, by the games both have rated. Everything here can already be
 * read in their diaries.
 */

/** With fewer games rated by both, a percentage would be luck. */
export const MATCH_FROM = 5;

/** Ratings this far apart (of 1–10: two and a half blocks) or more don't agree at all. */
const NOTHING_ALIKE = 5;

/** From two blocks apart, two players don't agree on a game. */
const DISAGREE = 4;

export interface TasteMatch {
  /** Games both have rated. */
  shared: number;
  /** 100 when every rating is the same; null with too few games to tell. */
  percent: number | null;
}

/**
 * The last rating each of the players gave each game: `user_id`, `game_id`, `rating`. With `where`,
 * only from those saves.
 */
export const lastRatings = (userIds: string[], where?: SQL) => sql`(
  select distinct on (user_id, game_id) user_id, game_id, rating from ${saves}
   where ${and(sql`user_id = any(${sql.param(userIds)}) and rating is not null`, where)}
   order by user_id, game_id, created_at desc, id desc)`;

/** How well a player's taste matches each of the others', by their id. Without games in common, 0 shared. */
export async function getTasteMatches(
  db: DbOrTx,
  userId: string,
  others: string[],
): Promise<Map<string, TasteMatch>> {
  const matches = new Map<string, TasteMatch>(
    others.map((id) => [id, { shared: 0, percent: null }]),
  );
  if (others.length === 0) return matches;
  const rows = await db.execute<{ id: string; shared: number; percent: number }>(sql`
    with rated as ${lastRatings([userId, ...others])}
    select theirs.user_id as id, count(*)::int as shared,
           round(100 * avg(greatest(0, 1 - abs(mine.rating - theirs.rating) / ${NOTHING_ALIKE}::numeric)))::int as percent
      from rated mine join rated theirs on theirs.game_id = mine.game_id and theirs.user_id <> ${userId}
     where mine.user_id = ${userId}
     group by theirs.user_id`);
  for (const { id, shared, percent } of rows)
    matches.set(id, { shared, percent: shared >= MATCH_FROM ? percent : null });
  return matches;
}

/** A game both have rated, from 1 to 10. */
export interface RatedByBoth {
  game: GameSummary;
  yours: number;
  theirs: number;
}

export interface LovedGame {
  game: GameSummary;
  rating: number;
}

export interface TasteComparison extends TasteMatch {
  /** Games both have played, rated or not. */
  played: number;
  /** Rated 4 blocks or more by both, the best first. */
  bothLove: RatedByBoth[];
  /** Two blocks or more apart, the furthest first. */
  disagree: RatedByBoth[];
  /** Loved by the other player, and new to you. */
  forYou: LovedGame[];
  /** Loved by you, and new to them. */
  forThem: LovedGame[];
}

/** A player's taste next to someone else's (`otherId`): how alike, and on which games. */
export async function compareTastes(
  db: DbOrTx,
  userId: string,
  otherId: string,
  { limit = 12, safety }: { limit?: number } & SafetyOptions = {},
): Promise<TasteComparison> {
  const [matches, played, rated, forYou, forThem] = await Promise.all([
    getTasteMatches(db, userId, [otherId]),
    countPlayedByBoth(db, userId, otherId),
    db.execute<{ id: string; yours: number; theirs: number }>(sql`
      with rated as ${lastRatings([userId, otherId])}
      select mine.game_id as id, mine.rating as yours, theirs.rating as theirs
        from rated mine join rated theirs on theirs.game_id = mine.game_id
        join ${games} g on g.id = mine.game_id
       where mine.user_id = ${userId} and theirs.user_id = ${otherId}
       order by g.popularity desc, g.id`),
    listLovedBy(db, otherId, { newTo: userId, limit, safety }),
    // Without what they said isn't for them: only they know that.
    listLovedBy(db, userId, { newTo: otherId, limit, safety: false }),
  ]);
  const apart = (game: { yours: number; theirs: number }) => Math.abs(game.yours - game.theirs);
  const loved = [...rated]
    .filter((game) => game.yours >= LOVED && game.theirs >= LOVED)
    .sort((a, b) => b.yours + b.theirs - (a.yours + a.theirs))
    .slice(0, limit);
  const against = [...rated]
    .filter((game) => apart(game) >= DISAGREE)
    .sort((a, b) => apart(b) - apart(a))
    .slice(0, limit);
  const cards = new Map(
    (
      await getGamesByIds(
        db,
        [...loved, ...against].map((game) => game.id),
      )
    ).map((game) => [game.id, game]),
  );
  const withCard = (list: typeof loved) =>
    list.flatMap(({ id, yours, theirs }) => {
      const game = cards.get(id);
      return game ? [{ game, yours, theirs }] : [];
    });
  return {
    ...(matches.get(otherId) ?? { shared: 0, percent: null }),
    played,
    bothLove: withCard(loved),
    disagree: withCard(against),
    forYou,
    forThem,
  };
}

async function countPlayedByBoth(db: DbOrTx, userId: string, otherId: string) {
  const playedBy = (id: string) => sql`(
    select game_id from ${libraryEntries}
     where user_id = ${id} and status in ('finished', 'playing', 'paused', 'dropped')
    union select game_id from ${saves} where user_id = ${id})`;
  const [row] = await db.execute<{ games: number }>(sql`
    select count(*)::int as games from ${playedBy(userId)} mine
      join ${playedBy(otherId)} theirs on theirs.game_id = mine.game_id`);
  return Number(row?.games ?? 0);
}

/** Games a player rated 4 blocks or more, the best first; with `newTo`, those that player doesn't have. */
export async function listLovedBy(
  db: DbOrTx,
  userId: string,
  { newTo, limit = 12, safety }: { newTo?: string; limit?: number } & SafetyOptions = {},
): Promise<LovedGame[]> {
  const rows = await db
    .select({ ...summaryColumns, rating: sql<number>`loved.rating` })
    .from(sql`${lastRatings([userId])} loved`)
    .innerJoin(games, sql`${games.id} = loved.game_id`)
    .where(
      and(
        sql`loved.rating >= ${LOVED}`,
        listed,
        presentable,
        newTo ? isNewTo(newTo, { safety }) : undefined,
      ),
    )
    .orderBy(sql`loved.rating desc`, desc(games.popularity), games.id)
    .limit(limit);
  return rows.map(({ rating, ...game }) => ({ game, rating }));
}

/**
 * Games someone else rated and the player hasn't, to rate until there's a match: the ones the
 * player has played first, then the best known. Not the ones waiting to be played.
 */
export async function listToCompareOn(
  db: DbOrTx,
  userId: string,
  otherId: string,
  { limit = 10 }: { limit?: number } = {},
): Promise<GameSummary[]> {
  const mine = and(eq(saves.userId, userId), sql`${saves.gameId} = ${games.id}`);
  const played = sql`(${libraryEntries.status} is not null or exists (
    select 1 from ${saves} where ${mine}))`;
  return db
    .select(summaryColumns)
    .from(sql`${lastRatings([otherId])} theirs`)
    .innerJoin(games, sql`${games.id} = theirs.game_id`)
    .leftJoin(
      libraryEntries,
      and(eq(libraryEntries.userId, userId), eq(libraryEntries.gameId, games.id)),
    )
    .where(
      and(
        sql`${libraryEntries.status} is distinct from 'queued'`,
        sql`${libraryEntries.status} is distinct from 'wishlist'`,
        sql`not exists (select 1 from ${saves} where ${mine} and ${saves.rating} is not null)`,
      ),
    )
    .orderBy(desc(played), desc(games.popularity), games.id)
    .limit(limit);
}

/** The people a player follows who share games with them, the closest taste first. */
export async function listFriendMatches(
  db: DbOrTx,
  userId: string,
  { limit = 50, safety }: { limit?: number } & SafetyOptions = {},
): Promise<{ person: PersonBrief; match: TasteMatch }[]> {
  const people = await db
    .select({ id: users.id, handle: users.handle, name: users.name, image: users.image })
    .from(follows)
    .innerJoin(users, eq(users.id, follows.followedId))
    .where(and(eq(follows.followerId, userId), notBlocked(userId, users.id, { safety })))
    .orderBy(desc(follows.createdAt))
    .limit(500);
  const matches = await getTasteMatches(
    db,
    userId,
    people.map((person) => person.id),
  );
  return people
    .map((person) => ({ person, match: matches.get(person.id) ?? { shared: 0, percent: null } }))
    .sort(
      (a, b) =>
        (b.match.percent ?? -1) - (a.match.percent ?? -1) ||
        b.match.shared - a.match.shared ||
        a.person.handle.localeCompare(b.person.handle),
    )
    .slice(0, limit);
}

import type { DbOrTx } from "@memcard/db";
import { follows, games, libraryEntries, reviews, saves, users } from "@memcard/db/schema";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { type GameSummary, summaryColumns } from "./games.ts";
import { friendsPlayingNow } from "./play-timer.ts";
import { notBlocked, type SafetyOptions, shownReview } from "./safety.ts";
import type { LibraryStatus } from "./validation.ts";

/**
 * Finding friends and seeing what they play: the home page's "Friends are
 * playing" row and the People page (search, suggestions).
 */

export interface PersonBrief {
  id: string;
  handle: string;
  name: string;
  image: string | null;
}

/** A game, and the people a player follows who are playing it (or love it: suggestions.ts). */
export interface GameWithFriends {
  game: GameSummary;
  /** `live`: they're at it right now (play-timer.ts). */
  friends: (PersonBrief & { live?: boolean })[];
}

/**
 * Games the people you follow have on Playing, newest first, each with who is
 * playing it, most recently set first; and before all of those, who is playing
 * right now. A game two friends play shows once, with both.
 */
export async function friendsPlaying(
  db: DbOrTx,
  viewerId: string,
  { limit = 12, safety }: { limit?: number } & SafetyOptions = {},
): Promise<GameWithFriends[]> {
  const theirs = and(eq(follows.followerId, viewerId), notBlocked(viewerId, users.id, { safety }));
  const playing = and(eq(libraryEntries.userId, users.id), eq(libraryEntries.status, "playing"));
  const most = Math.min(Math.max(limit, 1), 50);
  const [now, newest] = await Promise.all([
    // Previews don't have the timers (migration 0036).
    safety === false ? [] : friendsPlayingNow(db, viewerId),
    // The games first, so one that everybody plays doesn't crowd out the rest.
    db
      .select({ gameId: libraryEntries.gameId })
      .from(follows)
      .innerJoin(users, eq(users.id, follows.followedId))
      .innerJoin(libraryEntries, playing)
      .where(theirs)
      .groupBy(libraryEntries.gameId)
      .orderBy(desc(sql`max(${libraryEntries.updatedAt})`), libraryEntries.gameId)
      .limit(most),
  ]);
  const gameIds = [
    ...new Set([...now.map(({ game }) => game.id), ...newest.map(({ gameId }) => gameId)]),
  ].slice(0, most);
  if (gameIds.length === 0) return [];
  const rows = await db
    .select({
      game: summaryColumns,
      id: users.id,
      handle: users.handle,
      name: users.name,
      image: users.image,
    })
    .from(follows)
    .innerJoin(users, eq(users.id, follows.followedId))
    .innerJoin(libraryEntries, playing)
    .innerJoin(games, eq(games.id, libraryEntries.gameId))
    .where(and(theirs, inArray(libraryEntries.gameId, gameIds)))
    .orderBy(desc(libraryEntries.updatedAt), users.handle);
  const byGame = new Map<string, GameWithFriends>();
  for (const { game, ...friend } of [...now.map((one) => ({ ...one, live: true })), ...rows]) {
    const entry = byGame.get(game.id);
    if (!entry) byGame.set(game.id, { game, friends: [friend] });
    else if (!entry.friends.some(({ id }) => id === friend.id)) entry.friends.push(friend);
  }
  return gameIds.flatMap((id) => {
    const entry = byGame.get(id);
    return entry ? [entry] : [];
  });
}

export interface FriendOnGame extends PersonBrief {
  status: LibraryStatus | null;
  /** Their latest rating of the game (1–10). */
  rating: number | null;
  /** Their latest save with a review anyone can read, to link to. */
  reviewSaveId: string | null;
}

/**
 * People you follow who have this game on any status or have saved it: how
 * they rated it and where they are with it. Those who rated it come first,
 * highest rating first.
 */
export async function friendsOnGame(
  db: DbOrTx,
  viewerId: string,
  gameId: string,
  { limit = 12, safety }: { limit?: number } & SafetyOptions = {},
): Promise<FriendOnGame[]> {
  const theirs = sql`s.user_id = ${personId} and s.game_id = ${gameId}`;
  const rating = sql<number | null>`(
    select s.rating from ${saves} s where ${theirs} and s.rating is not null
     order by s.created_at desc limit 1)`;
  return db
    .select({
      id: users.id,
      handle: users.handle,
      name: users.name,
      image: users.image,
      status: libraryEntries.status,
      rating,
      reviewSaveId: sql<string | null>`(
        select s.id from ${saves} s join ${reviews} r on r.save_id = s.id
         where ${theirs} and r.body <> '' and ${shownReview("r")}
         order by s.created_at desc limit 1)`,
    })
    .from(follows)
    .innerJoin(users, eq(users.id, follows.followedId))
    .leftJoin(
      libraryEntries,
      and(eq(libraryEntries.userId, users.id), eq(libraryEntries.gameId, gameId)),
    )
    .where(
      and(
        eq(follows.followerId, viewerId),
        sql`(${libraryEntries.status} is not null
          or exists (select 1 from ${saves} s where ${theirs}))`,
        notBlocked(viewerId, users.id, { safety }),
      ),
    )
    .orderBy(sql`${rating} desc nulls last`, users.handle)
    .limit(limit);
}

/** The listed user's id, qualified: drizzle prints a bare "id" in select lists, which subqueries misread. */
export const personId = sql.raw(`"users"."id"`);

/** The game someone set to Playing most recently, for a line under their name. */
const playingNow = sql<{ title: string; slug: string } | null>`(
  select json_build_object('title', g.title, 'slug', g.slug)
    from ${libraryEntries} le join ${games} g on g.id = le.game_id
   where le.user_id = ${personId} and le.status = 'playing'
   order by le.updated_at desc limit 1)`;

const followersCount = sql<number>`(select count(*)::int from ${follows} f where f.followed_id = ${personId})`;

/** A player for a PersonCard, as the viewer sees them. */
export function personFields(viewerId: string | null | undefined) {
  return {
    id: users.id,
    handle: users.handle,
    name: users.name,
    image: users.image,
    bio: users.bio,
    playing: playingNow,
    followers: followersCount,
    following: viewerId
      ? sql<boolean>`exists (select 1 from ${follows} f
          where f.follower_id = ${viewerId} and f.followed_id = ${personId})`
      : sql<boolean>`false`,
  };
}

export type PersonResult = Awaited<ReturnType<typeof searchPeople>>[number];

/**
 * People whose handle or name contains the query (case-insensitive): an exact
 * handle first, then handles that start with it, then the most followed.
 */
export async function searchPeople(
  db: DbOrTx,
  query: string,
  {
    viewerId,
    limit = 24,
    safety,
  }: { viewerId?: string | null; limit?: number } & SafetyOptions = {},
) {
  const text = query.trim().replace(/^@/, "").toLowerCase().slice(0, 60);
  if (!text) return [];
  const pattern = `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return db
    .select(personFields(viewerId))
    .from(users)
    .where(
      and(
        sql`(lower(${users.handle}) like ${pattern} or lower(${users.name}) like ${pattern})`,
        viewerId ? ne(users.id, viewerId) : undefined,
        notBlocked(viewerId, users.id, { safety }),
      ),
    )
    .orderBy(
      desc(sql`lower(${users.handle}) = ${text}`),
      desc(sql`lower(${users.handle}) like ${`${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`}`),
      desc(followersCount),
      users.handle,
    )
    .limit(Math.min(Math.max(limit, 1), 50));
}

/**
 * People to follow: those who follow you back first, then people followed by
 * people you follow, then those with the most games in common with you. Only
 * people who have logged something, and not anyone you already follow.
 */
export async function suggestPeople(
  db: DbOrTx,
  viewerId: string,
  { limit = 12, safety }: { limit?: number } & SafetyOptions = {},
) {
  const followsYou = sql<boolean>`exists (select 1 from ${follows} f
    where f.follower_id = ${personId} and f.followed_id = ${viewerId})`;
  const mutual = sql<number>`(select count(*)::int from ${follows} f
    join ${follows} mine on mine.followed_id = f.follower_id and mine.follower_id = ${viewerId}
    where f.followed_id = ${personId})`;
  const shared = sql<number>`(select count(*)::int from ${libraryEntries} theirs
    join ${libraryEntries} ours on ours.game_id = theirs.game_id and ours.user_id = ${viewerId}
    where theirs.user_id = ${personId})`;
  return db
    .select({ ...personFields(viewerId), followsYou, mutual, shared })
    .from(users)
    .where(
      and(
        ne(users.id, viewerId),
        sql`not exists (select 1 from ${follows} f
          where f.follower_id = ${viewerId} and f.followed_id = ${personId})`,
        sql`exists (select 1 from ${libraryEntries} le where le.user_id = ${personId})`,
        notBlocked(viewerId, users.id, { safety }),
      ),
    )
    .orderBy(desc(followsYou), desc(mutual), desc(shared), desc(followersCount), users.handle)
    .limit(Math.min(Math.max(limit, 1), 50));
}

export type PersonSuggestion = Awaited<ReturnType<typeof suggestPeople>>[number];

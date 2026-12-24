import type { DbOrTx } from "@memcard/db";
import {
  follows,
  games,
  listItems,
  lists,
  playtimeSnapshots,
  reviews,
  saves,
  users,
} from "@memcard/db/schema";
import {
  and,
  asc,
  countDistinct,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lte,
  ne,
  not,
  sql,
} from "drizzle-orm";
import { listed, listPopularGames } from "./browse.ts";
import { type GameSummary, hasCover, isGoty, primaryGenreSlug, summaryColumns } from "./games.ts";
import { listCardColumns, withFirstGames } from "./lists.ts";
import { notBlocked, reviewShown, type SafetyOptions, shelfShown } from "./safety.ts";

/**
 * The front page's community rows: what people are playing this week, the
 * newest reviews, and shelves people made. Everything here is public and the
 * same for every visitor, so the web app caches it for a few minutes.
 */

const DAY_MS = 86_400_000;
export const POPULAR_WINDOW_DAYS = 7;
/** A week needs this many games, logged by at least two people, to be called "this week". */
export const QUIET_WEEK_GAMES = 6;

export interface PopularThisWeek {
  games: GameSummary[];
  /** False when the week was quiet and the row is all-time popularity (after any games from this week). */
  thisWeek: boolean;
}

/**
 * Saves a Steam sync made for a game the player already owned: bare (nothing
 * the player typed) and for a game whose playtime we track. Connecting Steam
 * makes hundreds at once, for games played years ago, so they aren't "logged
 * this week".
 */
const syncedSave = sql`(${saves.rating} is null and ${saves.startedOn} is null
  and ${saves.finishedOn} is null and ${saves.platformId} is null
  and not exists (select 1 from ${reviews} r where r.save_id = ${saves.id})
  and exists (select 1 from ${playtimeSnapshots} ps
              where ps.user_id = ${saves.userId} and ps.game_id = ${saves.gameId}))`;

/**
 * Games the most people logged in the last seven days. Counts people, not
 * saves, so one player logging replays doesn't push a game up. Imported saves
 * (played long ago, elsewhere) and Steam's baseline saves are left out. Only
 * games Browse would show (listed kinds with a cover).
 *
 * A quiet week (fewer than QUIET_WEEK_GAMES games, or one player) is topped up
 * with all-time popularity and isn't called "this week"; a busy one shows only
 * this week's games.
 */
export async function popularThisWeek(
  db: DbOrTx,
  { limit = 18, now = new Date() }: { limit?: number; now?: Date } = {},
): Promise<PopularThisWeek> {
  const since = new Date(now.getTime() - POPULAR_WINDOW_DAYS * DAY_MS);
  const inWeek = and(
    gt(saves.createdAt, since),
    lte(saves.createdAt, now),
    isNull(saves.importedAt),
    not(syncedSave),
    listed,
    hasCover,
  );
  const [week, [activity]] = await Promise.all([
    db
      .select(summaryColumns)
      .from(saves)
      .innerJoin(games, eq(games.id, saves.gameId))
      .where(inWeek)
      .groupBy(games.id)
      .orderBy(
        desc(countDistinct(saves.userId)),
        desc(sql`count(*)`),
        desc(games.popularity),
        asc(games.id),
      )
      .limit(limit),
    db
      .select({ players: countDistinct(saves.userId) })
      .from(saves)
      .innerJoin(games, eq(games.id, saves.gameId))
      .where(inWeek),
  ]);
  if (week.length >= QUIET_WEEK_GAMES && (activity?.players ?? 0) >= 2) {
    return { games: week, thisWeek: true };
  }

  // Ask for enough to fill the row after skipping this week's games.
  const allTime = await listPopularGames(db, limit + week.length);
  const seen = new Set(week.map((g) => g.id));
  const topUp = allTime.filter((g) => !seen.has(g.id)).slice(0, limit - week.length);
  return { games: [...week, ...topUp], thisWeek: false };
}

/**
 * The newest written reviews for the front page. Reviews that came in with an
 * import (written elsewhere, long ago) and blank ones are left out, and so are
 * games the catalogue doesn't list; a review written here later on an imported
 * save still shows. Spoilers are flagged for the card to mask. Reviews moderators
 * hid are left out, and for a signed-in viewer, those of anyone blocked either way.
 */
export async function listFrontPageReviews(
  db: DbOrTx,
  limit = 6,
  options: { viewerId?: string | null } & SafetyOptions = {},
) {
  return db
    .select({
      saveId: saves.id,
      rating: saves.rating,
      body: reviews.body,
      hasSpoilers: reviews.hasSpoilers,
      createdAt: reviews.createdAt,
      author: { id: users.id, handle: users.handle, name: users.name, image: users.image },
      game: {
        slug: games.slug,
        title: games.title,
        coverUrl: games.coverUrl,
        primaryGenre: primaryGenreSlug,
        goty: isGoty,
      },
    })
    .from(reviews)
    .innerJoin(saves, eq(saves.id, reviews.saveId))
    .innerJoin(users, eq(users.id, saves.userId))
    .innerJoin(games, eq(games.id, saves.gameId))
    .where(
      and(
        // An import writes its reviews in the same transaction; an hour clears any clock skew.
        sql`(${saves.importedAt} is null or ${reviews.createdAt} > ${saves.importedAt} + interval '1 hour')`,
        sql`btrim(${reviews.body}) <> ''`,
        listed,
        reviewShown(options),
        notBlocked(options.viewerId, saves.userId, options),
      ),
    )
    .orderBy(desc(reviews.createdAt), asc(saves.id))
    .limit(limit);
}

export type FrontPageShelf = Awaited<ReturnType<typeof listRecentShelves>>[number];

/**
 * Recently changed shelves that hold at least one game, each with its owner,
 * size and first four covers. At most one per player, so one busy player
 * doesn't fill the row. Private shelves and those moderators hid are left out.
 * For a signed-in viewer, only other people's: first those they follow, and
 * none by anyone blocked either way.
 */
export async function listRecentShelves(db: DbOrTx, limit = 6, viewerId?: string | null) {
  const latestPerOwner = db
    .selectDistinctOn([lists.userId], { id: lists.id })
    .from(lists)
    .where(
      and(
        shelfShown,
        sql`exists (select 1 from ${listItems} i where i.list_id = ${lists.id})`,
        viewerId ? ne(lists.userId, viewerId) : undefined,
        notBlocked(viewerId, lists.userId),
      ),
    )
    .orderBy(lists.userId, desc(lists.updatedAt), asc(lists.id));
  const followed = sql`exists (select 1 from ${follows} f
    where f.follower_id = ${viewerId} and f.followed_id = ${lists.userId})`;
  const rows = await db
    .select({
      ...listCardColumns,
      owner: { handle: users.handle, name: users.name, image: users.image },
    })
    .from(lists)
    .innerJoin(users, eq(users.id, lists.userId))
    .where(inArray(lists.id, latestPerOwner))
    .orderBy(...(viewerId ? [desc(followed)] : []), desc(lists.updatedAt), asc(lists.id))
    .limit(limit);
  return withFirstGames(db, rows);
}

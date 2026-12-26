import type { DbOrTx } from "@memcard/db";
import {
  gameSeries,
  gameStats,
  games,
  listItems,
  lists,
  reviews,
  saves,
  series,
  users,
} from "@memcard/db/schema";
import { and, asc, count, desc, eq, gt, gte, inArray, max, ne, or, sql } from "drizzle-orm";
import { listed } from "./browse.ts";
import { hasCover } from "./games.ts";
import { reviewShown, type SafetyOptions, shelfShown } from "./safety.ts";

/**
 * What search engines are told about. Only pages worth landing on: the best-known games and the
 * ones players logged, people who have saved something, written reviews and lists with games on
 * them (none that are private or moderators hid).
 *
 * The other games, more than a hundred thousand, are left out: nobody has written about them, so
 * search engines rate a site full of such pages lower, and crawlers would read them one by one all
 * day. A game's page joins the sitemap as soon as someone logs it.
 */
export const SITEMAP_KNOWN_GAMES = 5_000;

/** A sitemap file may hold this many addresses. */
const SITEMAP_MAX = 50_000;

/** The games in the sitemap, best known first. All have cover art, like the ones Browse shows. */
export async function listSitemapGames(db: DbOrTx, known = SITEMAP_KNOWN_GAMES) {
  const best = db
    .select({ id: games.id })
    .from(games)
    .where(hasCover)
    .orderBy(desc(games.popularity), asc(games.id))
    .limit(known);
  const logged = db
    .select({ id: gameStats.gameId })
    .from(gameStats)
    .where(gt(gameStats.saveCount, 0));
  return db
    .select({ slug: games.slug, updatedAt: games.updatedAt })
    .from(games)
    .where(and(hasCover, or(inArray(games.id, best), inArray(games.id, logged))))
    .orderBy(desc(games.popularity), asc(games.id))
    .limit(SITEMAP_MAX);
}

/** The games whose page of games like them people look for: the best known of those that have one. */
export async function listSitemapGamesLike(db: DbOrTx, limit = 1_000) {
  return db
    .select({ slug: games.slug })
    .from(games)
    .where(and(listed, hasCover))
    .orderBy(desc(games.popularity), asc(games.id))
    .limit(limit);
}

/** Series of three games or more, best known first: people look for the order they came out in. */
export async function listSitemapSeries(db: DbOrTx, limit = 1_000) {
  return db
    .select({ slug: series.slug })
    .from(series)
    .innerJoin(gameSeries, eq(gameSeries.seriesId, series.id))
    .innerJoin(games, and(eq(games.id, gameSeries.gameId), listed))
    .groupBy(series.id)
    .having(gte(count(), 3))
    .orderBy(desc(max(games.popularity)), asc(series.slug))
    .limit(limit);
}

/** Profiles with at least one save, most recently active first. */
export async function listSitemapProfiles(db: DbOrTx, limit = 20_000) {
  const lastSave = max(saves.updatedAt);
  return db
    .select({
      handle: users.handle,
      // Decoded like the column, so callers get a Date rather than the driver's text.
      updatedAt: sql`greatest(${users.updatedAt}, ${lastSave})`.mapWith(users.updatedAt),
    })
    .from(users)
    .innerJoin(saves, eq(saves.userId, users.id))
    .groupBy(users.id)
    .orderBy(desc(lastSave))
    .limit(limit);
}

/** Saves with a written review, newest first. */
export async function listSitemapReviews(
  db: DbOrTx,
  options: { limit?: number } & SafetyOptions = {},
) {
  return db
    .select({ saveId: saves.id, updatedAt: reviews.updatedAt })
    .from(saves)
    .innerJoin(reviews, eq(reviews.saveId, saves.id))
    .where(and(ne(reviews.body, ""), reviewShown(options)))
    .orderBy(desc(reviews.updatedAt))
    .limit(options.limit ?? 20_000);
}

/** Lists with at least one game, most recently changed first. */
export async function listSitemapLists(db: DbOrTx, limit = 20_000) {
  return db
    .select({ id: lists.id, handle: users.handle, updatedAt: lists.updatedAt })
    .from(lists)
    .innerJoin(users, eq(users.id, lists.userId))
    .where(
      and(
        shelfShown,
        sql`exists(select 1 from ${listItems} where ${listItems.listId} = ${lists.id})`,
      ),
    )
    .orderBy(desc(lists.updatedAt))
    .limit(limit);
}

import type { DbOrTx } from "@memcard/db";
import { games, listItems, lists, reviews, saves, users } from "@memcard/db/schema";
import { and, asc, count, desc, eq, max, ne, sql } from "drizzle-orm";
import { hasCover } from "./games.ts";
import { reviewShown, type SafetyOptions, shelfShown } from "./safety.ts";

/**
 * What search engines are told about. Only pages worth landing on: games with
 * cover art (the same ones Browse shows), people who have saved something,
 * written reviews and lists with games on them (none that are private or moderators hid). Game
 * pages come in fixed-size parts, since the catalogue is far bigger than one sitemap file may hold
 * (50,000 addresses).
 *
 * Every game is listed. A signed-out game page costs about 16 ms of CPU to render (measured
 * December 2026), so a crawl of the whole catalogue is about half an hour of the hosting
 * plan's CPU. Share images cost about 110 ms each, which is why robots.txt keeps crawlers off
 * them (app/robots.ts) rather than shortening this list.
 */
export const SITEMAP_GAMES_PER_PART = 10_000;

/** How many sitemap parts the catalogue needs. */
export async function countSitemapGameParts(db: DbOrTx) {
  const [row] = await db.select({ n: count() }).from(games).where(hasCover);
  return Math.ceil((row?.n ?? 0) / SITEMAP_GAMES_PER_PART);
}

/** One part of the game list, in a stable order so each part keeps its games. */
export async function listSitemapGames(db: DbOrTx, part: number) {
  return db
    .select({ slug: games.slug, updatedAt: games.updatedAt })
    .from(games)
    .where(hasCover)
    .orderBy(asc(games.id))
    .limit(SITEMAP_GAMES_PER_PART)
    .offset(Math.max(0, Math.floor(part)) * SITEMAP_GAMES_PER_PART);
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

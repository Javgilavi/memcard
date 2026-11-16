import type { DbOrTx } from "@memcard/db";
import { games, libraryEntries, listItems, lists, reviews, saves, users } from "@memcard/db/schema";
import { and, asc, desc, eq, max, ne, sql } from "drizzle-orm";
import { hasCover } from "./games.ts";
import { reviewShown, type SafetyOptions } from "./safety.ts";

/**
 * What search engines are told about. Only pages worth landing on: the games players care
 * about (below), people who have saved something, written reviews and lists with games on
 * them (none moderators hid).
 *
 * Game pages are capped: the catalogue has well over 100,000 games, and every page a crawler
 * reads is rendered on the server, which the free hosting plan pays for in CPU time. Listing
 * them all got the site paused. Pages left out still work and can still be found through
 * links; they just aren't handed to crawlers as a to-do list.
 */
export const SITEMAP_GAME_LIMIT = 5_000;

/**
 * Someone logged it, has it in their library (queue, playing…) or put it on a shelf. One set
 * built once (a hashed lookup), not a check against three tables for each of the catalogue's
 * games.
 */
const playersCare = sql<boolean>`${games.id} in (
  select ${saves.gameId} from ${saves}
  union select ${libraryEntries.gameId} from ${libraryEntries}
  union select ${listItems.gameId} from ${listItems}
)`;

/**
 * The game pages in the sitemap: games with cover art (the same ones Browse shows), those
 * players care about first, then the most popular, up to `limit`.
 */
export async function listSitemapGames(db: DbOrTx, limit = SITEMAP_GAME_LIMIT) {
  return db
    .select({ slug: games.slug, updatedAt: games.updatedAt })
    .from(games)
    .where(hasCover)
    .orderBy(desc(playersCare), desc(games.popularity), asc(games.id))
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
        eq(lists.isHidden, false),
        sql`exists(select 1 from ${listItems} where ${listItems.listId} = ${lists.id})`,
      ),
    )
    .orderBy(desc(lists.updatedAt))
    .limit(limit);
}

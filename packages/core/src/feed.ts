import type { DbOrTx } from "@memcard/db";
import { follows, games, reviews, saves, users } from "@memcard/db/schema";
import { and, desc, eq, isNull, lt } from "drizzle-orm";
import { isGoty, primaryGenreSlug } from "./games.ts";
import { notBlocked, reviewShown, type SafetyOptions } from "./safety.ts";

/**
 * Recent saves by the people a user follows. A save is the activity: it
 * carries the rating, review and status. This stays a single indexed query
 * (see docs/03-architecture.md, "The feed is computed on read"); a separate
 * activities table can come later if we add other kinds of activity.
 * Reviews moderators hid are left off their saves; blocking removes follows,
 * and anyone blocked either way is left out too, in case a follow slipped in.
 */
export async function listFeed(
  db: DbOrTx,
  userId: string,
  options: { before?: Date; limit?: number } & SafetyOptions = {},
) {
  const rows = await db
    .select({
      saveId: saves.id,
      createdAt: saves.createdAt,
      finishedOn: saves.finishedOn,
      rating: saves.rating,
      isReplay: saves.isReplay,
      author: { id: users.id, handle: users.handle, name: users.name, image: users.image },
      game: {
        id: games.id,
        slug: games.slug,
        title: games.title,
        coverUrl: games.coverUrl,
        primaryGenre: primaryGenreSlug,
        goty: isGoty,
      },
      review: { body: reviews.body, hasSpoilers: reviews.hasSpoilers },
    })
    .from(follows)
    .innerJoin(saves, eq(saves.userId, follows.followedId))
    .innerJoin(users, eq(users.id, saves.userId))
    .innerJoin(games, eq(games.id, saves.gameId))
    .leftJoin(reviews, and(eq(reviews.saveId, saves.id), reviewShown(options)))
    .where(
      and(
        eq(follows.followerId, userId),
        notBlocked(userId, saves.userId, options),
        // Imported games were played elsewhere, some time ago: they'd bury the feed.
        isNull(saves.importedAt),
        options.before ? lt(saves.createdAt, options.before) : undefined,
      ),
    )
    .orderBy(desc(saves.createdAt))
    .limit(options.limit ?? 30);
  return rows.map((r) => ({ ...r, review: r.review?.body ? r.review : null }));
}

export type FeedItem = Awaited<ReturnType<typeof listFeed>>[number];

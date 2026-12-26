import type { DbOrTx } from "@memcard/db";
import { follows, games, reviews, saves, users } from "@memcard/db/schema";
import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import { utcDay } from "./daily.ts";
import { isGoty, primaryGenreSlug } from "./games.ts";
import { listPlayedWith } from "./played-with.ts";
import { notBlocked, reviewShown, type SafetyOptions } from "./safety.ts";

/**
 * Recent saves by the people a user follows. A save is the activity: it
 * carries the rating, review and status. This stays a single indexed query
 * (see docs/03-architecture.md, "The feed is computed on read"); a separate
 * activities table can come later if we add other kinds of activity.
 * Reviews moderators hid are left off their saves; blocking removes follows,
 * and anyone blocked either way is left out too, in case a follow slipped in.
 * `after`, a save id, continues right after that entry; its row is read in SQL,
 * so its exact time is used.
 */
export async function listFeed(
  db: DbOrTx,
  userId: string,
  options: { before?: Date; after?: string; limit?: number } & SafetyOptions = {},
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
        options.after
          ? // A save deleted since the last page can't say where to go on: start again.
            sql`(not exists (select 1 from ${saves} c where c.id = ${options.after})
              or (${saves.createdAt}, ${saves.id}) < (
                select c.created_at, c.id from ${saves} c where c.id = ${options.after}))`
          : undefined,
      ),
    )
    .orderBy(desc(saves.createdAt), desc(saves.id))
    .limit(options.limit ?? 30);
  const playedWith = await listPlayedWith(
    db,
    rows.map(({ saveId }) => saveId),
    { ...options, viewerId: userId },
  );
  return rows.map((r) => ({
    ...r,
    review: r.review?.body ? r.review : null,
    playedWith: playedWith.get(r.saveId) ?? [],
  }));
}

export type FeedItem = Awaited<ReturnType<typeof listFeed>>[number];

/**
 * The feed with what a player logged on one day put together, where the newest of it was: an
 * evening of filling in a diary mustn't bury what everyone else did. What has a review stays by
 * itself, to be read. A group of one is an entry like any other.
 */
export function groupFeed(items: FeedItem[]): FeedItem[][] {
  const groups: FeedItem[][] = [];
  const ofTheDay = new Map<string, FeedItem[]>();
  for (const item of items) {
    const key = `${item.author.id} ${utcDay(item.createdAt)}`;
    const group = item.review ? undefined : ofTheDay.get(key);
    if (group) {
      group.push(item);
      continue;
    }
    const started = [item];
    groups.push(started);
    if (!item.review) ofTheDay.set(key, started);
  }
  return groups;
}

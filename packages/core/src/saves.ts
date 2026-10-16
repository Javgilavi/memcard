import type { DbOrTx } from "@memcard/db";
import { games, platforms, playSessions, reviews, saves, users } from "@memcard/db/schema";
import { and, asc, desc, eq, isNull, lt, sql } from "drizzle-orm";
import { forbidden, notFound } from "./errors.ts";
import { isGoty, primaryGenreSlug } from "./games.ts";
import { setStatus } from "./library.ts";
import { notBlocked, reviewShown, type SafetyOptions } from "./safety.ts";
import { recomputeGameStats } from "./stats.ts";
import {
  parse,
  type SaveInput,
  type SaveUpdate,
  type SessionInput,
  saveInputSchema,
  saveUpdateSchema,
  sessionInputSchema,
} from "./validation.ts";

/**
 * Logs a playthrough: the save, its optional review, and the user's status
 * for the game, in one transaction.
 */
export async function logSave(db: DbOrTx, userId: string, input: SaveInput) {
  const data = parse(saveInputSchema, input);
  return db.transaction(async (tx) => {
    const [game] = await tx.select({ id: games.id }).from(games).where(eq(games.id, data.gameId));
    if (!game) throw notFound("Game");

    const [save] = await tx
      .insert(saves)
      .values({
        userId,
        gameId: data.gameId,
        platformId: data.platformId ?? null,
        startedOn: data.startedOn ?? null,
        finishedOn: data.finishedOn ?? null,
        rating: data.rating ?? null,
        isReplay: data.isReplay,
      })
      .returning({ id: saves.id });
    if (!save) throw new Error("Insert returned no row");

    if (data.review) {
      await tx.insert(reviews).values({ saveId: save.id, ...data.review });
    }
    await setStatus(tx, userId, data.gameId, data.status);
    await recomputeGameStats(tx, data.gameId);
    return save;
  });
}

async function getOwnedSave(db: DbOrTx, userId: string, saveId: string) {
  const [save] = await db.select().from(saves).where(eq(saves.id, saveId));
  if (!save) throw notFound("Save");
  if (save.userId !== userId) throw forbidden();
  return save;
}

export async function updateSave(db: DbOrTx, userId: string, saveId: string, input: SaveUpdate) {
  const data = parse(saveUpdateSchema, input);
  return db.transaction(async (tx) => {
    const save = await getOwnedSave(tx, userId, saveId);
    const next = {
      platformId: data.platformId === undefined ? save.platformId : data.platformId,
      startedOn: data.startedOn === undefined ? save.startedOn : data.startedOn,
      finishedOn: data.finishedOn === undefined ? save.finishedOn : data.finishedOn,
      rating: data.rating === undefined ? save.rating : data.rating,
      isReplay: data.isReplay ?? save.isReplay,
    };
    // Re-validate the merged dates, since each side may come from a different source.
    parse(saveInputSchema, { gameId: save.gameId, ...next });

    await tx.update(saves).set(next).where(eq(saves.id, saveId));

    if (data.review === null) {
      await tx.delete(reviews).where(eq(reviews.saveId, saveId));
    } else if (data.review) {
      await tx
        .insert(reviews)
        .values({ saveId, ...data.review })
        .onConflictDoUpdate({
          target: reviews.saveId,
          set: { ...data.review, updatedAt: new Date() },
        });
    }
    if (data.status) await setStatus(tx, userId, save.gameId, data.status);
    await recomputeGameStats(tx, save.gameId);
  });
}

export async function deleteSave(db: DbOrTx, userId: string, saveId: string) {
  return db.transaction(async (tx) => {
    const save = await getOwnedSave(tx, userId, saveId);
    await tx.delete(saves).where(eq(saves.id, saveId));
    await recomputeGameStats(tx, save.gameId);
    return { gameId: save.gameId };
  });
}

const saveListColumns = {
  id: saves.id,
  startedOn: saves.startedOn,
  finishedOn: saves.finishedOn,
  rating: saves.rating,
  isReplay: saves.isReplay,
  createdAt: saves.createdAt,
  game: {
    id: games.id,
    slug: games.slug,
    title: games.title,
    coverUrl: games.coverUrl,
    firstReleasedOn: games.firstReleasedOn,
    primaryGenre: primaryGenreSlug,
    goty: isGoty,
  },
  platform: platforms.name,
  review: { body: reviews.body, hasSpoilers: reviews.hasSpoilers },
};

/**
 * A save with its game, review, sessions and owner. Saves are public. A review
 * moderators hid comes back as null, with `reviewHidden` set and the text in
 * `hiddenReview`, only for its author's edit form (so saving keeps it).
 */
export async function getSave(db: DbOrTx, saveId: string, options: SafetyOptions = {}) {
  const [row] = await db
    .select({
      ...saveListColumns,
      platformId: saves.platformId,
      author: { id: users.id, handle: users.handle, name: users.name, image: users.image },
      reviewHidden: options.safety === false ? sql<boolean>`false` : reviews.isHidden,
    })
    .from(saves)
    .innerJoin(games, eq(games.id, saves.gameId))
    .innerJoin(users, eq(users.id, saves.userId))
    .leftJoin(platforms, eq(platforms.id, saves.platformId))
    .leftJoin(reviews, eq(reviews.saveId, saves.id))
    .where(eq(saves.id, saveId));
  if (!row) return null;
  const sessions = await db
    .select()
    .from(playSessions)
    .where(eq(playSessions.saveId, saveId))
    .orderBy(desc(playSessions.playedOn), desc(playSessions.createdAt));
  const { reviewHidden, ...save } = row;
  const hidden = Boolean(reviewHidden) && Boolean(row.review?.body);
  const review = row.review?.body ? row.review : null;
  return {
    ...save,
    review: hidden ? null : review,
    reviewHidden: hidden,
    hiddenReview: hidden ? review : null,
    sessions,
  };
}

export type SaveDetail = NonNullable<Awaited<ReturnType<typeof getSave>>>;

/**
 * The diary: a user's saves, newest first by the date they happened
 * (finish date, else start date, else when logged). Pages end on whole days
 * (`before`, a date) unless one day holds more than a page (an import logs
 * hundreds at once): then `after`, a save id, continues right after that
 * entry. The cursor's own row is read in SQL, so its exact time is used.
 */
export async function listDiary(
  db: DbOrTx,
  userId: string,
  options: { before?: string; after?: string; limit?: number } & SafetyOptions = {},
) {
  const day = sql<string>`coalesce(${saves.finishedOn}, ${saves.startedOn}, ${saves.createdAt}::date)`;
  const after = options.after
    ? sql`(${day}, ${saves.createdAt}, ${saves.id}) < (
        select coalesce(c.finished_on, c.started_on, c.created_at::date), c.created_at, c.id
          from ${saves} c where c.id = ${options.after} and c.user_id = ${userId})`
    : undefined;
  const rows = await db
    .select({ ...saveListColumns, day })
    .from(saves)
    .innerJoin(games, eq(games.id, saves.gameId))
    .leftJoin(platforms, eq(platforms.id, saves.platformId))
    .leftJoin(reviews, and(eq(reviews.saveId, saves.id), reviewShown(options)))
    .where(
      and(eq(saves.userId, userId), options.before ? lt(day, options.before) : undefined, after),
    )
    .orderBy(desc(day), desc(saves.createdAt), desc(saves.id))
    .limit(options.limit ?? 100);
  return rows.map((r) => ({ ...r, review: r.review?.body ? r.review : null }));
}

export type DiaryEntry = Awaited<ReturnType<typeof listDiary>>[number];

/**
 * Recent saves with reviews for a game page: not hidden by moderators, and
 * not by someone the viewer blocked or who blocked them.
 */
export async function listGameReviews(
  db: DbOrTx,
  gameId: string,
  options: { limit?: number; viewerId?: string | null } & SafetyOptions = {},
) {
  return db
    .select({
      saveId: saves.id,
      rating: saves.rating,
      body: reviews.body,
      hasSpoilers: reviews.hasSpoilers,
      createdAt: reviews.createdAt,
      author: { id: users.id, handle: users.handle, name: users.name, image: users.image },
    })
    .from(reviews)
    .innerJoin(saves, eq(saves.id, reviews.saveId))
    .innerJoin(users, eq(users.id, saves.userId))
    .where(
      and(
        eq(saves.gameId, gameId),
        reviewShown(options),
        notBlocked(options.viewerId, saves.userId, options),
      ),
    )
    .orderBy(desc(reviews.createdAt))
    .limit(options.limit ?? 10);
}

/** The user's own saves for a game, for the game page. */
export async function listUserSavesForGame(db: DbOrTx, userId: string, gameId: string) {
  return db
    .select({
      id: saves.id,
      rating: saves.rating,
      startedOn: saves.startedOn,
      finishedOn: saves.finishedOn,
      isReplay: saves.isReplay,
      platform: platforms.name,
    })
    .from(saves)
    .leftJoin(platforms, eq(platforms.id, saves.platformId))
    .where(and(eq(saves.userId, userId), eq(saves.gameId, gameId)))
    .orderBy(asc(saves.createdAt));
}

export async function addSession(db: DbOrTx, userId: string, saveId: string, input: SessionInput) {
  const data = parse(sessionInputSchema, input);
  await getOwnedSave(db, userId, saveId);
  const [session] = await db
    .insert(playSessions)
    .values({ saveId, playedOn: data.playedOn, minutes: data.minutes ?? null, note: data.note })
    .returning();
  return session;
}

export async function deleteSession(db: DbOrTx, userId: string, sessionId: string) {
  const [session] = await db
    .select({ saveId: playSessions.saveId })
    .from(playSessions)
    .where(eq(playSessions.id, sessionId));
  if (!session) throw notFound("Session");
  await getOwnedSave(db, userId, session.saveId);
  await db.delete(playSessions).where(eq(playSessions.id, sessionId));
  return session;
}

/** Newest reviews across the site, for the home page (leaving out what listGameReviews does). */
export async function listRecentReviews(
  db: DbOrTx,
  options: { limit?: number; viewerId?: string | null } & SafetyOptions = {},
) {
  return (
    db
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
      // Imported reviews were written elsewhere, some time ago: not "recent".
      .where(
        and(
          isNull(saves.importedAt),
          reviewShown(options),
          notBlocked(options.viewerId, saves.userId, options),
        ),
      )
      .orderBy(desc(reviews.createdAt))
      .limit(options.limit ?? 10)
  );
}

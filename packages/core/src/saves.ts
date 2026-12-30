import type { DbOrTx } from "@memcard/db";
import { games, platforms, playSessions, reviews, saves, users } from "@memcard/db/schema";
import { and, asc, desc, eq, gte, isNull, lt, type SQL, sql } from "drizzle-orm";
import { forbidden, notFound } from "./errors.ts";
import { isGoty, primaryGenreSlug } from "./games.ts";
import { assertWithinLimit, sentAgainSince } from "./limits.ts";
import { listPlayedWith, setPlayedWith } from "./played-with.ts";
import { notBlocked, reviewShown, type SafetyOptions } from "./safety.ts";
import { sessionColumns } from "./session-list.ts";
import { assertCanPostPublicly } from "./standing.ts";
import { recomputeGameStats } from "./stats.ts";
import { writeStatus } from "./status.ts";
import {
  parse,
  type SaveInput,
  type SaveUpdate,
  type SessionInput,
  saveInputSchema,
  saveUpdateSchema,
  sessionInputSchema,
} from "./validation.ts";

/** What a change to the diary says to the player's friends (discord.ts), if anything. */
export interface DiaryNews {
  saveId: string;
  /** They've just finished the game. */
  finished: boolean;
  /** They've written its review. */
  reviewed: boolean;
}

const NEWS_DAYS = 7;
/** Finishing a game is news for a week. Someone filling in their diary of 2019 tells nobody. */
const isRecent = (day: string) =>
  day >= new Date(Date.now() - NEWS_DAYS * 86_400_000).toISOString().slice(0, 10);

/** The save that the very same form made a moment ago, if it did. */
async function findSentBefore(
  tx: DbOrTx,
  sent: Pick<
    typeof saves.$inferSelect,
    "userId" | "gameId" | "platformId" | "startedOn" | "finishedOn" | "rating" | "isReplay"
  >,
  { review, playedWith = [] }: Pick<SaveInput, "review" | "playedWith">,
) {
  const { userId, gameId, platformId, startedOn, finishedOn, rating, isReplay } = sent;
  const alike = await tx
    .select({
      id: saves.id,
      with: sql<
        string[]
      >`array(select user_id from played_with where save_id = ${sql.raw('"saves"."id"')})`,
    })
    .from(saves)
    .leftJoin(reviews, eq(reviews.saveId, saves.id))
    .where(
      and(
        eq(saves.userId, userId),
        eq(saves.gameId, gameId),
        sql`(${saves.platformId}, ${saves.startedOn}, ${saves.finishedOn}, ${saves.rating}) is not distinct from (${platformId}::uuid, ${startedOn}::date, ${finishedOn}::date, ${rating}::smallint)`,
        eq(saves.isReplay, isReplay),
        review ? eq(reviews.body, review.body) : isNull(reviews.saveId),
        // One that came by itself, from a file or an account, isn't what they sent.
        isNull(saves.importedAt),
        isNull(saves.syncedFrom),
        gte(saves.createdAt, sentAgainSince()),
      ),
    );
  return alike.find(
    (save) =>
      save.with.length === playedWith.length && save.with.every((id) => playedWith.includes(id)),
  );
}

/**
 * Logs a playthrough: the save, its optional review, and the user's status
 * for the game, in one transaction. Sent twice, it's logged once.
 */
export async function logSave(db: DbOrTx, userId: string, input: SaveInput) {
  const data = parse(saveInputSchema, input);
  await assertWithinLimit(db, userId, "save");
  if (data.review) await assertCanPostPublicly(db, userId);
  return db.transaction(async (tx) => {
    const [game] = await tx.select({ id: games.id }).from(games).where(eq(games.id, data.gameId));
    if (!game) throw notFound("Game");

    const values = {
      userId,
      gameId: data.gameId,
      platformId: data.platformId ?? null,
      startedOn: data.startedOn ?? null,
      finishedOn: data.finishedOn ?? null,
      rating: data.rating ?? null,
      isReplay: data.isReplay,
    };
    // One at a time per player, so that the second of two at once finds the first.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`saves:${userId}`}))`);
    const before = await findSentBefore(tx, values, data);
    const [save] = before
      ? [before]
      : await tx.insert(saves).values(values).returning({ id: saves.id });
    if (!save) throw new Error("Insert returned no row");

    if (data.review && !before) {
      await tx.insert(reviews).values({ saveId: save.id, ...data.review });
    }
    if (data.playedWith?.length)
      await setPlayedWith(tx, userId, { id: save.id, gameId: data.gameId }, data.playedWith);
    await writeStatus(tx, userId, data.gameId, data.status);
    await recomputeGameStats(tx, data.gameId);
    const news: DiaryNews = {
      saveId: save.id,
      finished:
        !before && data.status === "finished" && !!data.finishedOn && isRecent(data.finishedOn),
      reviewed: !before && !!data.review,
    };
    return { id: save.id, news };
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
  await assertWithinLimit(db, userId, "save");
  return db.transaction(async (tx) => {
    const save = await getOwnedSave(tx, userId, saveId);
    let reviewed = false;
    if (data.review) {
      // The form sends the review along with every change: only new words ask for permission.
      const [was] = await tx
        .select({ body: reviews.body, hasSpoilers: reviews.hasSpoilers })
        .from(reviews)
        .where(eq(reviews.saveId, saveId));
      if (was?.body !== data.review.body || was.hasSpoilers !== data.review.hasSpoilers)
        await assertCanPostPublicly(tx, userId);
      reviewed = !was;
    }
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
      // A review moderators hid keeps its row, emptied: deleting it would drop its reports
      // and let the same text come back as a new, visible review. Read through to_jsonb
      // so this works where the column doesn't exist yet (previews).
      const [row] = await tx
        .select({
          hidden: sql<boolean>`coalesce((to_jsonb(${reviews}) ->> 'is_hidden')::boolean, false)`,
        })
        .from(reviews)
        .where(eq(reviews.saveId, saveId));
      if (row?.hidden)
        await tx
          .update(reviews)
          .set({ body: "", hasSpoilers: false })
          .where(eq(reviews.saveId, saveId));
      else await tx.delete(reviews).where(eq(reviews.saveId, saveId));
    } else if (data.review) {
      await tx
        .insert(reviews)
        .values({ saveId, ...data.review })
        .onConflictDoUpdate({
          target: reviews.saveId,
          set: { ...data.review, updatedAt: new Date() },
        });
    }
    if (data.playedWith) await setPlayedWith(tx, userId, save, data.playedWith);
    if (data.status) await writeStatus(tx, userId, save.gameId, data.status);
    await recomputeGameStats(tx, save.gameId);
    const finished =
      (data.status ?? "finished") === "finished" &&
      !save.finishedOn &&
      !!next.finishedOn &&
      isRecent(next.finishedOn);
    const news: DiaryNews = { saveId, finished, reviewed };
    return { gameId: save.gameId, news };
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
 * A save with its game, review, sessions, owner and who they played with. Saves are public. A review
 * moderators hid comes back as null, with `reviewHidden` set and the text in
 * `hiddenReview`, only for its author's edit form (so saving keeps it).
 */
export async function getSave(
  db: DbOrTx,
  saveId: string,
  options: SafetyOptions & { viewerId?: string } = {},
) {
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
  // The hours someone plays at are theirs alone; everyone else gets the day and the minutes.
  const own = options.viewerId === row.author.id;
  const [sessions, playedWith] = await Promise.all([
    db
      .select(sessionColumns(own))
      .from(playSessions)
      .where(eq(playSessions.saveId, saveId))
      .orderBy(desc(playSessions.playedOn), desc(playSessions.createdAt)),
    listPlayedWith(db, [saveId], options),
  ]);
  const { reviewHidden, ...save } = row;
  const hidden = Boolean(reviewHidden) && Boolean(row.review?.body);
  const review = row.review?.body ? row.review : null;
  return {
    ...save,
    review: hidden ? null : review,
    reviewHidden: hidden,
    hiddenReview: hidden ? review : null,
    sessions,
    playedWith: playedWith.get(saveId) ?? [],
  };
}

export type SaveDetail = NonNullable<Awaited<ReturnType<typeof getSave>>>;

/**
 * The day a save has in the diary: finished, else started, else logged. An import without dates
 * wasn't played the day it came in: it goes by its last session or, without any, comes after
 * everything else.
 */
const diaryDay = (save: SQL) => sql<string>`coalesce(
  ${save}.finished_on, ${save}.started_on,
  case when ${save}.imported_at is null then ${save}.created_at::date
    else (select max(ps.played_on) from ${playSessions} ps where ps.save_id = ${save}.id) end,
  '-infinity')`;

/**
 * The diary: a user's saves, newest first by the day they happened, which is null for those that
 * don't have one. Pages end on whole days (`before`, a date) unless one day holds more than a page:
 * then `after`, a save id, continues right after that entry. The cursor's own row is read in SQL,
 * so its exact time is used.
 */
export async function listDiary(
  db: DbOrTx,
  userId: string,
  options: { before?: string; after?: string; limit?: number } & SafetyOptions = {},
) {
  const day = diaryDay(sql`${saves}`);
  const after = options.after
    ? sql`(${day}, ${saves.createdAt}, ${saves.id}) < (
        select ${diaryDay(sql`c`)}, c.created_at, c.id
          from ${saves} c where c.id = ${options.after} and c.user_id = ${userId})`
    : undefined;
  const rows = await db
    .select({ ...saveListColumns, day })
    .from(saves)
    .innerJoin(games, eq(games.id, saves.gameId))
    .leftJoin(platforms, eq(platforms.id, saves.platformId))
    .leftJoin(reviews, and(eq(reviews.saveId, saves.id), reviewShown(options)))
    .where(
      and(
        eq(saves.userId, userId),
        options.before ? lt(day, options.before) : undefined,
        after,
        // A connected library arrives as hundreds of bare saves: they're in the library's lists,
        // and join the diary once they're played, dated, rated or reviewed.
        sql`not (${saves.importedAt} is not null and ${saves.finishedOn} is null
          and ${saves.startedOn} is null and ${saves.rating} is null
          and not exists (select 1 from ${reviews} r where r.save_id = ${saves}.id)
          and not exists (select 1 from ${playSessions} ps where ps.save_id = ${saves}.id))`,
      ),
    )
    .orderBy(desc(day), desc(saves.createdAt), desc(saves.id))
    .limit(options.limit ?? 100);
  return rows.map((r) => ({
    ...r,
    day: r.day === "-infinity" ? null : r.day,
    review: r.review?.body ? r.review : null,
  }));
}

export type DiaryEntry = Awaited<ReturnType<typeof listDiary>>[number];

/**
 * What a player added to their diary last, by when it became news: when they logged it or, for a
 * game that a connected account brought, when they finished it since. A library that arrives at
 * once isn't news, nor is what's rated in it.
 */
export async function listDiaryNews(
  db: DbOrTx,
  userId: string,
  options: { limit?: number } & SafetyOptions = {},
) {
  const at = sql<Date>`case when ${saves.importedAt} is null then ${saves.createdAt}
    else (${saves.finishedOn}::timestamp at time zone 'UTC') end`.mapWith(saves.createdAt);
  const rows = await db
    .select({ ...saveListColumns, at })
    .from(saves)
    .innerJoin(games, eq(games.id, saves.gameId))
    .leftJoin(platforms, eq(platforms.id, saves.platformId))
    .leftJoin(reviews, and(eq(reviews.saveId, saves.id), reviewShown(options)))
    .where(
      and(
        eq(saves.userId, userId),
        sql`(${saves.importedAt} is null
          or ${saves.finishedOn} >= (${saves.importedAt} at time zone 'UTC')::date)`,
      ),
    )
    .orderBy(desc(at), desc(saves.id))
    .limit(options.limit ?? 30);
  return rows.map((row) => ({ ...row, review: row.review?.body ? row.review : null }));
}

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
  await assertWithinLimit(db, userId, "save");
  // Session notes show on the public save page.
  if (data.note) await assertCanPostPublicly(db, userId);
  await getOwnedSave(db, userId, saveId);
  const [session] = await db
    .insert(playSessions)
    .values({ saveId, playedOn: data.playedOn, minutes: data.minutes ?? null, note: data.note })
    .returning();
  return session;
}

/**
 * Writes, changes or removes a session's note, also on one Steam logged: a later sync that makes
 * the session longer leaves its note alone. League days keep the match summary Riot gives them.
 */
export async function setSessionNote(db: DbOrTx, userId: string, sessionId: string, note: string) {
  const data = parse(sessionInputSchema.pick({ note: true }), { note });
  await assertWithinLimit(db, userId, "save");
  if (data.note) await assertCanPostPublicly(db, userId);
  const [session] = await db
    .select({ saveId: playSessions.saveId, source: playSessions.source })
    .from(playSessions)
    .where(eq(playSessions.id, sessionId));
  if (!session) throw notFound("Session");
  await getOwnedSave(db, userId, session.saveId);
  if (session.source === "riot") throw forbidden();
  await db.update(playSessions).set({ note: data.note }).where(eq(playSessions.id, sessionId));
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

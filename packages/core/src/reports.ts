import type { DbOrTx } from "@memcard/db";
import { contentReports, games, listItems, lists, reviews, saves, users } from "@memcard/db/schema";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { isCommunityModerator } from "./community.ts";
import { CoreError, forbidden, notFound } from "./errors.ts";
import { assertWithinLimit } from "./limits.ts";
import { tellWriter } from "./notices.ts";
import { recomputeGameStats } from "./stats.ts";
import { parse } from "./validation.ts";

/**
 * Reports of reviews, shelves and profiles, with the same reasons as
 * community reports. Each keeps a copy of what was reported, in case it's
 * edited before a moderator looks. One open report per person per thing:
 * reporting it again does nothing new. Moderators dismiss a report or act on
 * it: a review or shelf is hidden, a profile's name, bio and picture go back
 * to the defaults. Either way every open report on it closes, and the writer
 * is told what was hidden and why.
 */

export const REPORT_REASONS = ["spam", "harassment", "spoiler", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
const reasonSchema = z.enum(REPORT_REASONS);
const isId = (id: string) => z.uuid().safeParse(id).success;

async function fileReport(
  tx: DbOrTx,
  values: Omit<typeof contentReports.$inferInsert, "id" | "resolvedAt" | "createdAt">,
) {
  // The partial unique indexes keep one open report per person per thing, even for two at once.
  await tx.insert(contentReports).values(values).onConflictDoNothing();
}

export async function reportReview(
  db: DbOrTx,
  reporterId: string,
  saveId: string,
  rawReason: unknown,
) {
  const reason = parse(reasonSchema, rawReason);
  if (!isId(saveId)) throw notFound("Review");
  await assertWithinLimit(db, reporterId, "report");
  await db.transaction(async (tx) => {
    // Locked, so it can't be hidden or deleted mid-report.
    const [review] = await tx
      .select({
        authorId: saves.userId,
        body: reviews.body,
        isHidden: reviews.isHidden,
        game: games.title,
      })
      .from(reviews)
      .innerJoin(saves, eq(saves.id, reviews.saveId))
      .innerJoin(games, eq(games.id, saves.gameId))
      .where(eq(reviews.saveId, saveId))
      .for("update", { of: reviews });
    if (!review || review.isHidden) throw notFound("Review");
    if (review.authorId === reporterId)
      throw new CoreError("invalid", "You can't report your own review.");
    await fileReport(tx, {
      reporterId,
      kind: "review",
      saveId,
      reason,
      snapshot: { game: review.game, body: review.body },
    });
  });
}

export async function reportShelf(
  db: DbOrTx,
  reporterId: string,
  listId: string,
  rawReason: unknown,
) {
  const reason = parse(reasonSchema, rawReason);
  if (!isId(listId)) throw notFound("Shelf");
  await assertWithinLimit(db, reporterId, "report");
  await db.transaction(async (tx) => {
    const [list] = await tx
      .select({
        ownerId: lists.userId,
        title: lists.title,
        description: lists.description,
        isPrivate: lists.isPrivate,
        isHidden: lists.isHidden,
      })
      .from(lists)
      .where(eq(lists.id, listId))
      .for("update");
    if (!list || list.isPrivate || list.isHidden) throw notFound("Shelf");
    if (list.ownerId === reporterId)
      throw new CoreError("invalid", "You can't report your own shelf.");
    const notes = await tx
      .select({ game: games.title, note: listItems.note })
      .from(listItems)
      .innerJoin(games, eq(games.id, listItems.gameId))
      .where(and(eq(listItems.listId, listId), sql`${listItems.note} <> ''`))
      .orderBy(asc(listItems.position));
    await fileReport(tx, {
      reporterId,
      kind: "shelf",
      listId,
      reason,
      snapshot: {
        title: list.title,
        description: list.description,
        notes: notes.map((n) => `${n.game}: ${n.note}`).join("\n"),
      },
    });
  });
}

export async function reportProfile(
  db: DbOrTx,
  reporterId: string,
  profileId: string,
  rawReason: unknown,
) {
  const reason = parse(reasonSchema, rawReason);
  if (profileId === reporterId)
    throw new CoreError("invalid", "You can't report your own profile.");
  await assertWithinLimit(db, reporterId, "report");
  await db.transaction(async (tx) => {
    const [user] = await tx
      .select({ name: users.name, bio: users.bio, image: users.image })
      .from(users)
      .where(eq(users.id, profileId))
      .for("update");
    if (!user) throw notFound("User");
    await fileReport(tx, {
      reporterId,
      kind: "profile",
      profileId,
      reason,
      snapshot: { name: user.name, bio: user.bio, image: user.image },
    });
  });
}

const reporters = alias(users, "reporters");
const reviewAuthors = alias(users, "review_authors");
const shelfOwners = alias(users, "shelf_owners");
const profiles = alias(users, "profiles");

interface ReportBase {
  id: string;
  reason: ReportReason;
  createdAt: Date;
  reporterHandle: string;
  /** Whose it is. */
  author: string;
  /** The text as reported, and as it reads now: null when it's a shelf its owner made private. */
  reported: string;
  now: string | null;
}

export type ContentReport = ReportBase &
  (
    | { kind: "review"; saveId: string; game: string }
    | { kind: "shelf"; listId: string; title: string }
    | { kind: "profile"; profileId: string; reportedImage: string | null; image: string | null }
  );

/** Open reports of reviews, shelves and profiles, oldest first, for moderators. */
export async function listContentReports(
  db: DbOrTx,
  moderatorId: string,
): Promise<ContentReport[]> {
  if (!(await isCommunityModerator(db, moderatorId))) throw forbidden();
  const rows = await db
    .select({
      id: contentReports.id,
      kind: contentReports.kind,
      reason: contentReports.reason,
      createdAt: contentReports.createdAt,
      snapshot: contentReports.snapshot,
      reporterHandle: reporters.handle,
      saveId: contentReports.saveId,
      reviewBody: reviews.body,
      game: games.title,
      reviewAuthor: reviewAuthors.handle,
      listId: contentReports.listId,
      listTitle: lists.title,
      listDescription: lists.description,
      listPrivate: lists.isPrivate,
      listOwner: shelfOwners.handle,
      profileId: contentReports.profileId,
      profileHandle: profiles.handle,
      profileName: profiles.name,
      profileBio: profiles.bio,
      profileImage: profiles.image,
    })
    .from(contentReports)
    .innerJoin(reporters, eq(reporters.id, contentReports.reporterId))
    .leftJoin(reviews, eq(reviews.saveId, contentReports.saveId))
    .leftJoin(saves, eq(saves.id, contentReports.saveId))
    .leftJoin(games, eq(games.id, saves.gameId))
    .leftJoin(reviewAuthors, eq(reviewAuthors.id, saves.userId))
    .leftJoin(lists, eq(lists.id, contentReports.listId))
    .leftJoin(shelfOwners, eq(shelfOwners.id, lists.userId))
    .leftJoin(profiles, eq(profiles.id, contentReports.profileId))
    .where(isNull(contentReports.resolvedAt))
    .orderBy(asc(contentReports.createdAt))
    .limit(100);

  return rows.flatMap((row): ContentReport[] => {
    const base = {
      id: row.id,
      reason: row.reason,
      createdAt: row.createdAt,
      reporterHandle: row.reporterHandle,
    };
    const was = (key: string) => row.snapshot[key] ?? "";
    if (row.kind === "review" && row.saveId && row.reviewAuthor)
      return [
        {
          ...base,
          kind: "review",
          saveId: row.saveId,
          game: row.game ?? "",
          author: row.reviewAuthor,
          reported: was("body"),
          now: row.reviewBody ?? "",
        },
      ];
    if (row.kind === "shelf" && row.listId && row.listOwner)
      return [
        {
          ...base,
          kind: "shelf",
          listId: row.listId,
          title: row.listPrivate ? was("title") : (row.listTitle ?? ""),
          author: row.listOwner,
          reported: [was("title"), was("description"), was("notes")].filter(Boolean).join("\n"),
          now: row.listPrivate
            ? null
            : [row.listTitle, row.listDescription].filter(Boolean).join("\n"),
        },
      ];
    if (row.kind === "profile" && row.profileHandle)
      return [
        {
          ...base,
          kind: "profile",
          profileId: row.profileId ?? "",
          author: row.profileHandle,
          reported: [was("name"), was("bio")].filter(Boolean).join("\n"),
          reportedImage: row.snapshot.image ?? null,
          now: [row.profileName, row.profileBio].filter(Boolean).join("\n"),
          image: row.profileImage,
        },
      ];
    return [];
  });
}

/**
 * Dismisses a report, or acts on what it reports (see the top of this file).
 * Returns the picture a profile reset removed, for the app to delete from
 * media storage.
 */
export async function moderateContentReport(
  db: DbOrTx,
  moderatorId: string,
  reportId: string,
  action: "dismiss" | "hide",
): Promise<{ removedImage: string | null; ownerId: string | null }> {
  if (!(await isCommunityModerator(db, moderatorId))) throw forbidden();
  if (!isId(reportId)) throw notFound("Report");
  return db.transaction(async (tx) => {
    // One moderator at a time per reported thing: acting on two of its reports at once
    // would each lock their own report, then wait on the other's to close it.
    const [target] = await tx
      .select({
        saveId: contentReports.saveId,
        listId: contentReports.listId,
        profileId: contentReports.profileId,
      })
      .from(contentReports)
      .where(eq(contentReports.id, reportId));
    if (!target) throw notFound("Report");
    const key = `moderate:${target.saveId ?? target.listId ?? target.profileId}`;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`);
    const [report] = await tx
      .select()
      .from(contentReports)
      .where(and(eq(contentReports.id, reportId), isNull(contentReports.resolvedAt)))
      .for("update");
    if (!report) throw notFound("Report");
    const now = new Date();
    const close = (target: ReturnType<typeof eq>) =>
      tx
        .update(contentReports)
        .set({ resolvedAt: now })
        .where(and(target, isNull(contentReports.resolvedAt)));
    const nothing = { removedImage: null, ownerId: null };

    if (action === "dismiss") {
      await close(eq(contentReports.id, reportId));
      return nothing;
    }

    if (report.kind === "review" && report.saveId) {
      const [review] = await tx
        .select({ authorId: saves.userId, gameId: saves.gameId, game: games.title })
        .from(reviews)
        .innerJoin(saves, eq(saves.id, reviews.saveId))
        .innerJoin(games, eq(games.id, saves.gameId))
        .where(eq(reviews.saveId, report.saveId))
        .for("update", { of: reviews });
      if (!review) throw notFound("Review");
      await tx.update(reviews).set({ isHidden: true }).where(eq(reviews.saveId, report.saveId));
      await recomputeGameStats(tx, review.gameId);
      await close(eq(contentReports.saveId, report.saveId));
      await tellWriter(tx, {
        userId: review.authorId,
        moderatorId,
        subject: "review",
        targetId: report.saveId,
        reason: report.reason,
        title: review.game,
        path: `/saves/${report.saveId}`,
      });
      return { removedImage: null, ownerId: review.authorId };
    }

    if (report.kind === "shelf" && report.listId) {
      const [list] = await tx
        .select({ ownerId: lists.userId, title: lists.title, handle: users.handle })
        .from(lists)
        .innerJoin(users, eq(users.id, lists.userId))
        .where(eq(lists.id, report.listId))
        .for("update", { of: lists });
      if (!list) throw notFound("Shelf");
      await tx.update(lists).set({ isHidden: true }).where(eq(lists.id, report.listId));
      await close(eq(contentReports.listId, report.listId));
      await tellWriter(tx, {
        userId: list.ownerId,
        moderatorId,
        subject: "shelf",
        targetId: report.listId,
        reason: report.reason,
        title: list.title,
        path: `/u/${encodeURIComponent(list.handle)}/shelves/${report.listId}`,
      });
      return { removedImage: null, ownerId: list.ownerId };
    }

    if (report.kind === "profile" && report.profileId) {
      const [user] = await tx
        .select({ handle: users.handle, name: users.name, bio: users.bio, image: users.image })
        .from(users)
        .where(eq(users.id, report.profileId))
        .for("update");
      if (!user) throw notFound("User");
      // The defaults a new account gets: the handle as name, no bio, initials for a picture.
      await tx
        .update(users)
        .set({ name: user.handle, bio: "", image: null })
        .where(eq(users.id, report.profileId));
      await close(eq(contentReports.profileId, report.profileId));
      await tellWriter(tx, {
        userId: report.profileId,
        moderatorId,
        subject: "profile",
        targetId: null,
        removed: { name: user.name, bio: user.bio },
        reason: report.reason,
        title: null,
        path: "/settings",
      });
      return { removedImage: user.image, ownerId: report.profileId };
    }
    throw notFound("Report");
  });
}

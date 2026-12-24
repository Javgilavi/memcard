import type { Db, DbOrTx } from "@memcard/db";
import { moderationNotices, userSuspensions, users } from "@memcard/db/schema";
import { and, asc, eq, gt, isNotNull, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { isCommunityModerator } from "./community.ts";
import { CoreError, forbidden, notFound } from "./errors.ts";
import { endedEarly, tellWriter } from "./notices.ts";
import { parseNote, REPORT_REASONS } from "./reasons.ts";
import { clearSuspensionMark, markSuspended } from "./standing.ts";
import { parse } from "./validation.ts";

/**
 * Suspending accounts that keep breaking the rules, for a while or until a moderator lifts it. The
 * player keeps their diary (logging, ratings, private shelves), reads everything, and can export or
 * delete the account; what they can't do is reach other people (standing.ts). What broke the rules
 * is hidden on its own, by acting on its report; nothing else of theirs changes.
 *
 * They're told why and until when in their inbox and on every page, and can appeal (decisions.ts).
 */

/** How long a suspension can last, in days; the other choice is until a moderator lifts it. */
export const SUSPENSION_DAYS = [1, 7, 30] as const;
const DAY = 86_400_000;

const suspensionSchema = z.object({
  reason: z.enum(REPORT_REASONS),
  days: z.union(SUSPENSION_DAYS.map((days) => z.literal(days))).nullable(),
  /** What moderators tell the player, in their own words. */
  note: z.string().default(""),
});

/** The ones that still count: not lifted or replaced, and not run out. */
export const suspensionRunning = (now: Date) =>
  and(
    isNull(userSuspensions.endedAt),
    or(isNull(userSuspensions.until), gt(userSuspensions.until, now)),
  );

/** Suspends an account, or changes how long: a new suspension replaces the one before. */
export async function suspendUser(
  db: Db,
  moderatorId: string,
  userId: string,
  raw: unknown,
  now = new Date(),
) {
  if (!(await isCommunityModerator(db, moderatorId))) throw forbidden();
  const { reason, days, note: rawNote } = parse(suspensionSchema, raw);
  const note = parseNote(rawNote, reason);
  const until = days === null ? null : new Date(now.getTime() + days * DAY);
  await db.transaction(async (tx) => {
    // Locked, so two moderators at once end up with one suspension.
    const [player] = await tx
      .select({ role: users.role })
      .from(users)
      .where(eq(users.id, userId))
      .for("update");
    if (!player) throw notFound("User");
    if (player.role === "admin") throw new CoreError("invalid", "You can't suspend a moderator.");
    // The one before stops counting: now, or when it ran out if it did.
    const [last] = await tx
      .update(userSuspensions)
      .set({ endedAt: sql`least(${userSuspensions.until}, ${now.toISOString()}::timestamptz)` })
      .where(and(eq(userSuspensions.userId, userId), isNull(userSuspensions.endedAt)))
      .returning({
        id: userSuspensions.id,
        until: userSuspensions.until,
        endedAt: userSuspensions.endedAt,
      });
    // Changing it answers the appeal it had waiting: the player hears of the new one.
    if (last && endedEarly(last))
      await tx
        .update(moderationNotices)
        .set({ answeredAt: now, answeredBy: moderatorId })
        .where(
          and(
            eq(moderationNotices.userId, userId),
            eq(moderationNotices.targetId, last.id),
            isNotNull(moderationNotices.appealedAt),
            isNull(moderationNotices.answeredAt),
          ),
        );
    const [suspension] = await tx
      .insert(userSuspensions)
      .values({ userId, moderatorId, reason, note, until })
      .returning({ id: userSuspensions.id });
    if (!suspension) throw new Error("The suspension was not created");
    await markSuspended(tx, userId, until);
    await tellWriter(tx, {
      userId,
      moderatorId,
      subject: "account",
      targetId: suspension.id,
      reason,
      title: null,
      path: null,
    });
  });
}

/** Ends a suspension early, if it's still running. Part of taking the decision back (decisions.ts). */
export async function endSuspension(tx: DbOrTx, suspensionId: string, now: Date) {
  const [ended] = await tx
    .update(userSuspensions)
    .set({ endedAt: now })
    .where(and(eq(userSuspensions.id, suspensionId), suspensionRunning(now)))
    .returning({ userId: userSuspensions.userId });
  if (ended) await clearSuspensionMark(tx, ended.userId);
}

/** The suspension a player is under: until when, and the notice that says why. */
export async function getSuspension(db: DbOrTx, userId: string, now = new Date()) {
  const [row] = await db
    .select({ noticeId: moderationNotices.id, until: userSuspensions.until })
    .from(userSuspensions)
    .innerJoin(
      moderationNotices,
      and(
        eq(moderationNotices.targetId, userSuspensions.id),
        eq(moderationNotices.userId, userSuspensions.userId),
      ),
    )
    .where(and(eq(userSuspensions.userId, userId), suspensionRunning(now)));
  return row ?? null;
}

/** Who is suspended now, for moderators, the longest-standing first. */
export async function listSuspendedPlayers(db: DbOrTx, moderatorId: string, now = new Date()) {
  if (!(await isCommunityModerator(db, moderatorId))) throw forbidden();
  return db
    .select({
      noticeId: moderationNotices.id,
      handle: users.handle,
      reason: userSuspensions.reason,
      since: userSuspensions.createdAt,
      until: userSuspensions.until,
    })
    .from(userSuspensions)
    .innerJoin(users, eq(users.id, userSuspensions.userId))
    .innerJoin(moderationNotices, eq(moderationNotices.targetId, userSuspensions.id))
    .where(suspensionRunning(now))
    .orderBy(asc(userSuspensions.createdAt))
    .limit(100);
}

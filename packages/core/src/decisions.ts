import type { Db, DbOrTx } from "@memcard/db";
import {
  communityReplies,
  communityReports,
  communityThreads,
  contentReports,
  lists,
  moderationNotices,
  reviewCommentReports,
  reviewComments,
  reviews,
  saves,
  userSuspensions,
  users,
} from "@memcard/db/schema";
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { isCommunityModerator } from "./community.ts";
import { CoreError, forbidden, notFound } from "./errors.ts";
import {
  decisionState,
  NOTICE_SUBJECTS,
  type NoticeSubject,
  tellReportersItIsBack,
} from "./notices.ts";
import { recomputeGameStats } from "./stats.ts";
import { endSuspension, suspensionRunning } from "./suspensions.ts";
import { parse } from "./validation.ts";

/**
 * What moderators decided about a player, and changing their mind. Each decision is a notice in the
 * player's inbox (notices.ts). While it still has an effect, the player can appeal it, once, with
 * their side of the story. Moderators keep it or take it back, with a few words if they like, and
 * the same notice comes back unread with the answer. They can also take one back by themselves.
 *
 * Taking a decision back shows what was hidden, returns a reset profile's name and bio, or ends the
 * suspension. A reset profile's picture was deleted, so that has to be uploaded again.
 */

type Notice = typeof moderationNotices.$inferSelect;

const isId = (id: string) => z.uuid().safeParse(id).success;

/** What moderators hide, by subject: the table, its key and its flag. */
const HIDEABLE = {
  review: { table: reviews, id: reviews.saveId, isHidden: reviews.isHidden },
  shelf: { table: lists, id: lists.id, isHidden: lists.isHidden },
  comment: { table: reviewComments, id: reviewComments.id, isHidden: reviewComments.isHidden },
  shelf_comment: {
    table: reviewComments,
    id: reviewComments.id,
    isHidden: reviewComments.isHidden,
  },
  thread: { table: communityThreads, id: communityThreads.id, isHidden: communityThreads.isHidden },
  reply: { table: communityReplies, id: communityReplies.id, isHidden: communityReplies.isHidden },
} as const;

/**
 * Whether a decision still has an effect to take back: what it hid is still there and hidden (a
 * review its writer emptied isn't), a profile's old name and bio are known, the suspension runs.
 */
const inForce = (now: Date) => {
  const target = moderationNotices.targetId;
  const hidden = Object.entries(HIDEABLE).map(
    ([subject, { table, id, isHidden }]) => sql`when ${subject} then exists (
      select 1 from ${table} where ${id} = ${target} and ${isHidden}
      ${subject === "review" ? sql`and ${reviews.body} <> ''` : sql``})`,
  );
  return sql<boolean>`(${moderationNotices.undoneAt} is null and case ${moderationNotices.subject}
    ${sql.join(hidden, sql` `)}
    when 'profile' then ${moderationNotices.removed} is not null
    when 'account' then exists (
      select 1 from ${userSuspensions} where ${userSuspensions.id} = ${target} and ${suspensionRunning(now)})
    else false end)`;
};

/** Undoes what a decision did. What its player deleted or wrote since stays as it is. */
async function takeBack(tx: DbOrTx, notice: Notice, now: Date) {
  await tellReportersItIsBack(tx, notice.id, now);
  if (notice.subject === "profile") {
    if (!notice.removed) return;
    const [player] = await tx
      .select({ name: users.name, bio: users.bio, handle: users.handle })
      .from(users)
      .where(eq(users.id, notice.userId))
      .for("update");
    if (!player) return;
    await tx
      .update(users)
      .set({
        name: player.name === player.handle ? notice.removed.name : player.name,
        bio: player.bio === "" ? notice.removed.bio : player.bio,
      })
      .where(eq(users.id, notice.userId));
    return;
  }
  if (!notice.targetId) return;
  if (notice.subject === "account") return endSuspension(tx, notice.targetId, now);
  // A hidden review its writer took back was left empty (updateSave): nothing to show again.
  if (notice.subject === "review")
    await tx.delete(reviews).where(and(eq(reviews.saveId, notice.targetId), eq(reviews.body, "")));
  const { table, id } = HIDEABLE[notice.subject];
  await tx.execute(sql`update ${table} set is_hidden = false where ${id} = ${notice.targetId}`);
  if (notice.subject === "review") {
    const [save] = await tx
      .select({ gameId: saves.gameId })
      .from(saves)
      .where(eq(saves.id, notice.targetId));
    if (save) await recomputeGameStats(tx, save.gameId);
  }
}

const decisionColumns = {
  id: moderationNotices.id,
  subject: moderationNotices.subject,
  reason: moderationNotices.reason,
  title: moderationNotices.title,
  path: moderationNotices.path,
  createdAt: moderationNotices.createdAt,
  appeal: moderationNotices.appeal,
  appealedAt: moderationNotices.appealedAt,
  answer: moderationNotices.answer,
  answeredAt: moderationNotices.answeredAt,
  undoneAt: moderationNotices.undoneAt,
  /** What moderators wrote. */
  note: sql<string>`coalesce(${userSuspensions.note}, ${moderationNotices.note})`,
  /** For a suspension: when it runs out (null: when it's lifted), and when it stopped counting. */
  until: userSuspensions.until,
  endedAt: userSuspensions.endedAt,
};

const itsSuspension = and(
  eq(moderationNotices.subject, "account"),
  eq(userSuspensions.id, moderationNotices.targetId),
);

/** How a decision stands, and whether it's a suspension that ran out. */
function standing(
  row: Parameters<typeof decisionState>[0] & { subject: NoticeSubject; inForce: boolean },
) {
  const state = decisionState(row);
  const stopped = state === "undone" || state === "replaced";
  return { state, over: row.subject === "account" && !row.inForce && !stopped };
}

/** One decision about the player, for them to read: what, why, and what became of it. */
export async function getDecision(db: DbOrTx, userId: string, noticeId: string, now = new Date()) {
  if (!isId(noticeId)) return null;
  // Never the moderators' names.
  const [row] = await db
    .select({ ...decisionColumns, inForce: inForce(now) })
    .from(moderationNotices)
    .leftJoin(userSuspensions, itsSuspension)
    .where(
      and(
        eq(moderationNotices.id, noticeId),
        eq(moderationNotices.userId, userId),
        inArray(moderationNotices.subject, NOTICE_SUBJECTS),
      ),
    );
  if (!row) return null;
  return { ...row, ...standing(row), canAppeal: !row.appealedAt && row.inForce };
}

export type Decision = NonNullable<Awaited<ReturnType<typeof getDecision>>>;

export const APPEAL_MAX = 1000;
const appealSchema = z.object({
  appeal: z
    .string()
    .trim()
    .min(10, "Tell us a little more")
    .max(APPEAL_MAX, `Keep it under ${APPEAL_MAX} characters`),
});

/** The player asks moderators for another look at a decision. Once each, while it has an effect. */
export async function appealDecision(
  db: Db,
  userId: string,
  noticeId: string,
  raw: unknown,
  now = new Date(),
) {
  const { appeal } = parse(appealSchema, raw);
  if (!isId(noticeId)) throw notFound("Decision");
  await db.transaction(async (tx) => {
    const [notice] = await tx
      .select({ appealedAt: moderationNotices.appealedAt, inForce: inForce(now) })
      .from(moderationNotices)
      .where(and(eq(moderationNotices.id, noticeId), eq(moderationNotices.userId, userId)))
      .for("update");
    if (!notice) throw notFound("Decision");
    if (notice.appealedAt)
      throw new CoreError("conflict", "You've already asked for another look at this.");
    if (!notice.inForce) throw new CoreError("invalid", "This decision isn't in force any more.");
    await tx
      .update(moderationNotices)
      .set({ appeal, appealedAt: now })
      .where(eq(moderationNotices.id, noticeId));
  });
}

const waiting = and(isNotNull(moderationNotices.appealedAt), isNull(moderationNotices.answeredAt));

/** Appeals waiting for an answer, oldest first, with what was hidden. Not the moderator's own. */
export async function listAppeals(db: DbOrTx, moderatorId: string) {
  if (!(await isCommunityModerator(db, moderatorId))) throw forbidden();
  const decidedBy = alias(users, "decided_by");
  const about = (...subjects: NoticeSubject[]) => inArray(moderationNotices.subject, subjects);
  return db
    .select({
      ...decisionColumns,
      handle: users.handle,
      /** Who decided it, for another moderator to look if there is one. */
      moderator: decidedBy.handle,
      /** What it says, or said: null when it was deleted since, or for a suspension. */
      text: sql<string | null>`coalesce(
        ${reviews.body},
        ${reviewComments.body},
        ${communityReplies.body},
        ${communityThreads.title} || E'\n' || ${communityThreads.body},
        ${lists.title} || E'\n' || ${lists.description},
        (${moderationNotices.removed} ->> 'name') || E'\n' || (${moderationNotices.removed} ->> 'bio')
      )`,
    })
    .from(moderationNotices)
    .innerJoin(users, eq(users.id, moderationNotices.userId))
    .leftJoin(decidedBy, eq(decidedBy.id, moderationNotices.moderatorId))
    .leftJoin(userSuspensions, itsSuspension)
    .leftJoin(reviews, and(about("review"), eq(reviews.saveId, moderationNotices.targetId)))
    .leftJoin(
      reviewComments,
      and(about("comment", "shelf_comment"), eq(reviewComments.id, moderationNotices.targetId)),
    )
    .leftJoin(
      communityReplies,
      and(about("reply"), eq(communityReplies.id, moderationNotices.targetId)),
    )
    .leftJoin(
      communityThreads,
      and(about("thread"), eq(communityThreads.id, moderationNotices.targetId)),
    )
    .leftJoin(lists, and(about("shelf"), eq(lists.id, moderationNotices.targetId)))
    .where(and(waiting, ne(moderationNotices.userId, moderatorId)))
    .orderBy(asc(moderationNotices.appealedAt))
    .limit(100);
}

export type Appeal = Awaited<ReturnType<typeof listAppeals>>[number];

const answerSchema = z.object({
  decision: z.enum(["keep", "undo"]),
  answer: z.string().trim().max(APPEAL_MAX, `Keep it under ${APPEAL_MAX} characters`).default(""),
});

/** The notice, locked until the transaction ends, for a moderator who isn't the player it's about. */
async function lockForModerator(tx: DbOrTx, moderatorId: string, noticeId: string, now: Date) {
  if (!isId(noticeId)) throw notFound("Decision");
  const [row] = await tx
    .select({ notice: moderationNotices, inForce: inForce(now) })
    .from(moderationNotices)
    .where(eq(moderationNotices.id, noticeId))
    .for("update");
  if (!row) throw notFound("Decision");
  if (row.notice.userId === moderatorId) throw forbidden();
  return row;
}

/** A moderator answers an appeal: the decision stays, or is taken back. The player hears either way. */
export async function answerAppeal(
  db: Db,
  moderatorId: string,
  noticeId: string,
  raw: unknown,
  now = new Date(),
) {
  if (!(await isCommunityModerator(db, moderatorId))) throw forbidden();
  const { decision, answer } = parse(answerSchema, raw);
  await db.transaction(async (tx) => {
    const { notice } = await lockForModerator(tx, moderatorId, noticeId, now);
    if (!notice.appealedAt || notice.answeredAt) throw notFound("Appeal");
    if (decision === "undo") await takeBack(tx, notice, now);
    await tx
      .update(moderationNotices)
      .set({
        answer: answer || null,
        answeredAt: now,
        answeredBy: moderatorId,
        undoneAt: decision === "undo" ? now : null,
        readAt: null,
      })
      .where(eq(moderationNotices.id, noticeId));
  });
}

/** A moderator takes a decision back without waiting for an appeal: a mistake, or a suspension that's long enough. */
export async function undoDecision(
  db: Db,
  moderatorId: string,
  noticeId: string,
  now = new Date(),
) {
  if (!(await isCommunityModerator(db, moderatorId))) throw forbidden();
  await db.transaction(async (tx) => {
    const { notice, inForce } = await lockForModerator(tx, moderatorId, noticeId, now);
    if (notice.undoneAt) return;
    if (!inForce) throw new CoreError("invalid", "This decision isn't in force any more.");
    await takeBack(tx, notice, now);
    await tx
      .update(moderationNotices)
      .set({
        undoneAt: now,
        readAt: null,
        // It answers an appeal that was waiting, too.
        ...(notice.appealedAt && !notice.answeredAt
          ? { answeredAt: now, answeredBy: moderatorId }
          : {}),
      })
      .where(eq(moderationNotices.id, noticeId));
  });
}

/** What moderators know about a player before deciding: who they are and every decision about them, newest first. */
export async function getPlayerRecord(
  db: DbOrTx,
  moderatorId: string,
  handle: string,
  now = new Date(),
) {
  if (!(await isCommunityModerator(db, moderatorId))) throw forbidden();
  const [player] = await db
    .select({
      id: users.id,
      handle: users.handle,
      name: users.name,
      image: users.image,
      createdAt: users.createdAt,
      role: users.role,
    })
    .from(users)
    .where(eq(sql`lower(${users.handle})`, handle.toLowerCase()));
  if (!player) return null;
  const { role, ...rest } = player;
  const rows = await db
    .select({ ...decisionColumns, moderator: users.handle, inForce: inForce(now) })
    .from(moderationNotices)
    .leftJoin(users, eq(users.id, moderationNotices.moderatorId))
    .leftJoin(userSuspensions, itsSuspension)
    .where(eq(moderationNotices.userId, player.id))
    .orderBy(desc(moderationNotices.createdAt))
    .limit(100);
  return {
    player: { ...rest, isModerator: role === "admin" },
    decisions: rows.map((row) => ({ ...row, ...standing(row) })),
  };
}

export type PlayerRecord = NonNullable<Awaited<ReturnType<typeof getPlayerRecord>>>;

/** When each report and appeal that waits for a moderator arrived (not appeals of their own). */
export const waitingFor = (moderatorId: SQL) => sql`(
  select created_at as at from ${contentReports} where resolved_at is null
  union all select created_at from ${reviewCommentReports} where resolved_at is null
  union all select created_at from ${communityReports} where resolved_at is null
  union all select ${moderationNotices.appealedAt} from ${moderationNotices}
    where ${waiting} and ${moderationNotices.userId} <> ${moderatorId})`;

/** How many reports and appeals wait for this player to decide: none, unless they're a moderator. */
export async function countModerationWork(db: DbOrTx, userId: string) {
  const [row] = await db.execute<{ n: number }>(sql`
    select case when ${users.role} = 'admin'
      then (select count(*) from ${waitingFor(sql`${userId}`)} w)::int else 0 end as n
    from ${users} where ${users.id} = ${userId}`);
  return row?.n ?? 0;
}

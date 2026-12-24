import type { DbOrTx } from "@memcard/db";
import { moderationNotices, reportAnswers } from "@memcard/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

export type NoticeSubject = (typeof moderationNotices.$inferInsert)["subject"];
export type NoticeReason = (typeof moderationNotices.$inferInsert)["reason"];
/** Subjects this version knows how to show. */
export const NOTICE_SUBJECTS: NoticeSubject[] = [
  "review",
  "shelf",
  "profile",
  "comment",
  "shelf_comment",
  "thread",
  "reply",
  "account",
];

/**
 * Tells a player what moderators decided about them, and why: something of theirs was hidden, or
 * their account is suspended. It's the statement of reasons the EU Digital Services Act asks for
 * (docs/10), and what they appeal (decisions.ts). Returns the notice's id.
 */
export async function tellWriter(
  db: DbOrTx,
  notice: {
    userId: string;
    moderatorId: string;
    subject: NoticeSubject;
    /** The review's save, the shelf, comment, thread, reply or suspension; a profile has none. */
    targetId: string | null;
    reason: NoticeReason;
    title: string | null;
    path: string | null;
    /** What moderators add in their own words. */
    note?: string;
    /** What a reset profile said. */
    removed?: { name: string; bio: string };
  },
) {
  const [told] = await db
    .insert(moderationNotices)
    .values(notice)
    .returning({ id: moderationNotices.id });
  if (!told) throw new Error("The notice was not created");
  return told.id;
}

type ReportAnswer = typeof reportAnswers.$inferInsert;

export type ReportSubject = ReportAnswer["subject"];
export type ReportOutcome = ReportAnswer["outcome"];

/**
 * Tells everyone whose report was closed (`closed`) what moderators decided: it was hidden
 * (`noticeId`: the decision its writer got), its discussion was locked, or it stays. Not the
 * moderator who decided it, if they had reported it too.
 */
export async function tellReporters(
  db: DbOrTx,
  moderatorId: string,
  closed: { reporterId: string }[],
  answer: Pick<ReportAnswer, "authorId" | "subject" | "title" | "path" | "outcome" | "noticeId">,
) {
  const told = closed.filter(({ reporterId }) => reporterId !== moderatorId);
  if (told.length === 0) return;
  await db
    .insert(reportAnswers)
    .values(told.map(({ reporterId }) => ({ ...answer, userId: reporterId })));
}

/** Tells whoever reported something hidden that moderators took that back. */
export async function tellReportersItIsBack(db: DbOrTx, noticeId: string, now: Date) {
  await db
    .update(reportAnswers)
    .set({ outcome: "restored", readAt: null, createdAt: now })
    .where(eq(reportAnswers.noticeId, noticeId));
}

/** What moderators decided about something the player reported, for them to read. */
export async function getReportAnswer(db: DbOrTx, userId: string, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const { subject, title, path, outcome, createdAt } = reportAnswers;
  const [answer] = await db
    .select({ id: reportAnswers.id, subject, title, path, outcome, createdAt })
    .from(reportAnswers)
    .where(and(eq(reportAnswers.id, id), eq(reportAnswers.userId, userId)));
  return answer ?? null;
}

/** How a decision stands: as it was made, kept after an appeal, taken back, or (a suspension) replaced by another. */
export type DecisionState = "decided" | "kept" | "undone" | "replaced";

/** When a suspension runs out by itself (null: never), and when it stopped counting, if it did. */
type Ending = { until: Date | null; endedAt: Date | null };

/** Whether a suspension stopped before it ran out: a moderator lifted it, or put another in its place. */
export const endedEarly = ({ until, endedAt }: Ending) =>
  endedAt !== null && (until === null || endedAt < until);

export function decisionState(
  notice: Ending & { answeredAt: Date | null; undoneAt: Date | null },
): DecisionState {
  if (notice.undoneAt) return "undone";
  if (endedEarly(notice)) return "replaced";
  return notice.answeredAt ? "kept" : "decided";
}

/** When a notice last had news for the player: the decision itself, its answer, or it being taken back. */
export const noticeNewsAt = sql`greatest(${moderationNotices.createdAt}, ${moderationNotices.answeredAt}, ${moderationNotices.undoneAt})`;

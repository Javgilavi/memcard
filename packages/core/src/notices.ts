import type { DbOrTx } from "@memcard/db";
import { moderationNotices } from "@memcard/db/schema";
import { sql } from "drizzle-orm";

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
 * (docs/10), and what they appeal (decisions.ts).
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
    /** What a reset profile said. */
    removed?: { name: string; bio: string };
  },
) {
  await db.insert(moderationNotices).values(notice);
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

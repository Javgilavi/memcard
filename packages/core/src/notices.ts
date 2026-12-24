import type { DbOrTx } from "@memcard/db";
import { moderationNotices } from "@memcard/db/schema";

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
];

/**
 * Tells a writer that moderators hid something of theirs, what and why: the
 * statement of reasons the EU Digital Services Act asks for (docs/10).
 */
export async function tellWriter(
  db: DbOrTx,
  notice: {
    userId: string;
    subject: NoticeSubject;
    reason: NoticeReason;
    title: string | null;
    path: string | null;
  },
) {
  await db.insert(moderationNotices).values(notice);
}

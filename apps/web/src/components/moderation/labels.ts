import type { NoticeReason, NoticeSubject } from "@memcard/core";
import { t } from "@/lib/i18n";

/** The reasons people choose when they report something, and moderators when they decide. */
export const REASONS = {
  spam: "community.reportSpam",
  harassment: "community.reportHarassment",
  spoiler: "community.reportSpoiler",
  illegal: "community.reportIllegal",
  other: "community.reportOther",
} as const satisfies Record<NoticeReason, string>;

/** "@ana's review of Hades": what a report or decision is about, for moderators. */
export const about = (subject: NoticeSubject, author: string, title: string | null) =>
  t(`moderation.about.${subject}`, { author, title: title ?? t("moderation.titleHidden") });

/** A player's record, where moderators see every decision about them and can suspend the account. */
export const recordPath = (handle: string) =>
  `/community/moderation/players/${encodeURIComponent(handle)}`;

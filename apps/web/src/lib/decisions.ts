import type { InboxItem } from "@memcard/core";
import { formatDate } from "./format";
import { t } from "./i18n";

type Told = Pick<
  Extract<InboxItem, { kind: "moderation" }>,
  "subject" | "reason" | "title" | "until"
>;

/** What moderators decided about the player and why, in a sentence (the DSA's statement of reasons). */
export function describeDecision({ subject, reason: code, title, until }: Told) {
  const reason = t(`safety.reasons.${code}`);
  if (subject === "account")
    return until
      ? t("inbox.moderationSuspended", { until: formatDate(until), reason })
      : t("inbox.moderationSuspendedOpen", { reason });
  if (subject === "profile") return t("inbox.moderationProfile", { reason });
  const what = subject === "shelf_comment" ? "shelfComment" : subject;
  return title
    ? t(`inbox.notice.${what}`, { title, reason })
    : t(`inbox.notice.${what}Untitled`, { reason });
}

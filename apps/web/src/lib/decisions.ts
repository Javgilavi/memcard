import type { InboxItem, NoticeSubject } from "@memcard/core";
import { formatDate } from "./format";
import { t } from "./i18n";

/** How the messages call a comment on a shelf. */
const nameOf = <S extends NoticeSubject>(subject: S) =>
  (subject === "shelf_comment" ? "shelfComment" : subject) as
    | Exclude<S, "shelf_comment">
    | "shelfComment";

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
  const what = nameOf(subject);
  return title
    ? t(`inbox.notice.${what}`, { title, reason })
    : t(`inbox.notice.${what}Untitled`, { reason });
}

type Answer = Pick<Extract<InboxItem, { kind: "report" }>, "subject" | "title" | "outcome">;

/** What moderators decided about something the player reported, in a sentence. */
export function describeAnswer({ subject, title, outcome }: Answer) {
  if (subject === "profile") {
    const reset = outcome === "hidden" || outcome === "restored";
    return t(reset ? `reportAnswer.profile.${outcome}` : "reportAnswer.profile.kept", {
      title: title ?? "",
    });
  }
  const key = nameOf(subject);
  const what = title
    ? t(`reportAnswer.what.${key}`, { title })
    : t(`reportAnswer.what.${key}Untitled`);
  return t(`reportAnswer.${outcome}`, { what });
}

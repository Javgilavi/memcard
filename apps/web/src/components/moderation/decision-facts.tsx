import type { NoticeSubject } from "@memcard/core";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { Words } from "./row";

/** How long a suspension lasts. */
export const lasts = (until: Date | null) =>
  until ? t("moderation.untilDate", { date: formatDate(until) }) : t("moderation.untilLifted");

/** Who decided it and when, how long it lasts, and what they told the player. */
export function DecisionFacts({
  decision,
}: {
  decision: {
    subject: NoticeSubject;
    createdAt: Date;
    moderator: string | null;
    until: Date | null;
    note: string | null;
  };
}) {
  const date = formatDate(decision.createdAt);
  return (
    <>
      <p className="text-sm text-ink-muted">
        {decision.moderator
          ? t("moderation.decidedBy", { moderator: decision.moderator, date })
          : t("moderation.decidedOn", { date })}
        {decision.subject === "account" ? `, ${lasts(decision.until)}` : null}
      </p>
      {decision.note ? <Words label={t("moderation.note")}>{decision.note}</Words> : null}
    </>
  );
}

import { isCommunityModerator, listCommentReports, listCommunityReports } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTransition } from "@/components/ui/transitions";
import { communityAvailable } from "@/lib/community-availability";
import { formatRelative } from "@/lib/format";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { moderateCommentReportAction, moderateReportAction } from "../actions";

export const metadata: Metadata = { title: t("community.moderation") };

const REASONS = {
  spam: "community.reportSpam",
  harassment: "community.reportHarassment",
  spoiler: "community.reportSpoiler",
  other: "community.reportOther",
} as const;
export const dynamic = "force-dynamic";

export default async function CommunityModerationPage() {
  if (!communityAvailable()) notFound();
  const viewer = await requireViewer("/community/moderation");
  const db = getDb();
  if (!(await isCommunityModerator(db, viewer.id))) notFound();
  const [reports, commentReports] = await Promise.all([
    listCommunityReports(db, viewer.id),
    listCommentReports(db, viewer.id),
  ]);
  return (
    <PageTransition>
      <div className="community-simple-page">
        <Link href="/community" className="community-back-link">
          ← {t("community.title")}
        </Link>
        <p className="community-overline">COMMUNITY / STAFF</p>
        <h1>{t("community.moderation")}</h1>
        <h2>{t("community.discussionReports")}</h2>
        {reports.length ? (
          <ol className="community-report-list">
            {reports.map((report) => (
              <li key={report.id}>
                <div>
                  <strong>{report.reason}</strong>
                  <span>
                    {report.replyId ? "Reply in " : "Thread: "}
                    <Link href={`/community/${report.threadId}`}>{report.threadTitle}</Link>
                  </span>
                  <small>
                    Reported by @{report.reporterHandle} · {formatRelative(report.createdAt)}
                  </small>
                </div>
                <form action={moderateReportAction.bind(null, report.id)}>
                  <button type="submit" name="decision" value="dismiss">
                    {t("community.dismiss")}
                  </button>
                  <button type="submit" name="decision" value="hide">
                    {t("community.hide")}
                  </button>
                  <button type="submit" name="decision" value="lock">
                    {t("community.lock")}
                  </button>
                </form>
              </li>
            ))}
          </ol>
        ) : (
          <div className="community-empty">
            <span aria-hidden="true">✓</span>
            <p>{t("community.moderationEmpty")}</p>
          </div>
        )}
        <h2>{t("comments.moderation")}</h2>
        {commentReports.length ? (
          <ol className="community-report-list">
            {commentReports.map((report) => (
              <li key={report.id}>
                <div>
                  <strong>{t(REASONS[report.reason])}</strong>
                  <span>
                    <Link href={`/saves/${report.saveId}#comments`}>
                      {t("comments.moderationOn", { title: report.game })}
                    </Link>
                  </span>
                  {/* What was reported, and what it says now if it was edited since. */}
                  <span className="break-words whitespace-pre-line">
                    {report.reportedBody && report.reportedBody !== report.body
                      ? `${t("comments.reportedText")} ${report.reportedBody}\n${t("comments.nowText")} ${report.body}`
                      : report.body}
                  </span>
                  <small>
                    {t("comments.reportedBy", {
                      handle: report.reporterHandle,
                      time: formatRelative(report.createdAt),
                    })}
                  </small>
                </div>
                <form action={moderateCommentReportAction.bind(null, report.id)}>
                  <button type="submit" name="decision" value="dismiss">
                    {t("community.dismiss")}
                  </button>
                  <button type="submit" name="decision" value="hide">
                    {t("community.hide")}
                  </button>
                </form>
              </li>
            ))}
          </ol>
        ) : (
          <div className="community-empty">
            <span aria-hidden="true">✓</span>
            <p>{t("community.moderationEmpty")}</p>
          </div>
        )}
      </div>
    </PageTransition>
  );
}

import { isCommunityModerator, listCommunityReports } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTransition } from "@/components/ui/transitions";
import { communityAvailable } from "@/lib/community-availability";
import { formatRelative } from "@/lib/format";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { moderateReportAction } from "../actions";

export const metadata: Metadata = { title: t("community.moderation") };
export const dynamic = "force-dynamic";

export default async function CommunityModerationPage() {
  if (!communityAvailable()) notFound();
  const viewer = await requireViewer("/community/moderation");
  const db = getDb();
  if (!(await isCommunityModerator(db, viewer.id))) notFound();
  const reports = await listCommunityReports(db, viewer.id);
  return (
    <PageTransition>
      <div className="community-simple-page">
        <Link href="/community" className="community-back-link">
          ← {t("community.title")}
        </Link>
        <p className="community-overline">COMMUNITY / STAFF</p>
        <h1>{t("community.moderation")}</h1>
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
      </div>
    </PageTransition>
  );
}

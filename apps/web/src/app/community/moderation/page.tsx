import {
  type ContentReport,
  isCommunityModerator,
  listCommentReports,
  listCommunityReports,
  listContentReports,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/profile/avatar";
import Link from "@/components/ui/link";
import { PageTransition } from "@/components/ui/transitions";
import { communityAvailable } from "@/lib/community-availability";
import { formatRelative } from "@/lib/format";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import {
  moderateCommentReportAction,
  moderateContentReportAction,
  moderateReportAction,
} from "../actions";

export const metadata: Metadata = { title: t("community.moderation") };

const REASONS = {
  spam: "community.reportSpam",
  harassment: "community.reportHarassment",
  spoiler: "community.reportSpoiler",
  other: "community.reportOther",
} as const;
export const dynamic = "force-dynamic";

/** What was reported, and what it says now if it was changed since (or made private). */
function ReportedText({ reported, now }: { reported: string; now: string | null }) {
  return (
    <span className="break-words whitespace-pre-line">
      {reported && reported !== now
        ? `${t("comments.reportedText")} ${reported}\n${t("comments.nowText")} ${now ?? t("safety.nowPrivate")}`
        : now || reported}
    </span>
  );
}

const ACT = {
  review: "safety.hideReview",
  shelf: "safety.hideShelf",
  profile: "safety.resetProfile",
} as const;

function ContentReports({ reports, title }: { reports: ContentReport[]; title: string }) {
  return (
    <>
      <h2>{title}</h2>
      {reports.length ? (
        <ol className="community-report-list">
          {reports.map((report) => (
            <li key={report.id}>
              <div>
                <strong>{t(REASONS[report.reason])}</strong>
                <span>
                  {report.kind === "review" ? (
                    <Link href={`/saves/${report.saveId}`}>
                      {t("safety.moderationReviewOn", {
                        author: report.author,
                        title: report.game,
                      })}
                    </Link>
                  ) : report.kind === "shelf" ? (
                    <Link href={`/u/${encodeURIComponent(report.author)}/shelves/${report.listId}`}>
                      {t("safety.moderationShelfBy", {
                        author: report.author,
                        title: report.title,
                      })}
                    </Link>
                  ) : (
                    <Link href={`/u/${encodeURIComponent(report.author)}`}>
                      {t("safety.moderationProfileOf", { author: report.author })}
                    </Link>
                  )}
                </span>
                <ReportedText reported={report.reported} now={report.now} />
                {report.kind === "profile" && (report.reportedImage || report.image) ? (
                  <span className="flex flex-wrap gap-4">
                    {report.reportedImage && report.reportedImage !== report.image ? (
                      <span className="flex items-center gap-2">
                        <Avatar
                          user={{ name: report.author, image: report.reportedImage }}
                          size={40}
                        />
                        {t("safety.reportedPicture")}
                      </span>
                    ) : null}
                    {report.image ? (
                      <span className="flex items-center gap-2">
                        <Avatar user={{ name: report.author, image: report.image }} size={40} />
                        {t("safety.currentPicture")}
                      </span>
                    ) : null}
                  </span>
                ) : null}
                <small>
                  {t("comments.reportedBy", {
                    handle: report.reporterHandle,
                    time: formatRelative(report.createdAt),
                  })}
                </small>
              </div>
              <form action={moderateContentReportAction.bind(null, report.id)}>
                <button type="submit" name="decision" value="dismiss">
                  {t("community.dismiss")}
                </button>
                <button type="submit" name="decision" value="hide">
                  {t(ACT[report.kind])}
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
    </>
  );
}

export default async function CommunityModerationPage() {
  if (!communityAvailable()) notFound();
  const viewer = await requireViewer("/community/moderation");
  const db = getDb();
  if (!(await isCommunityModerator(db, viewer.id))) notFound();
  const [reports, commentReports, contentReports] = await Promise.all([
    listCommunityReports(db, viewer.id),
    listCommentReports(db, viewer.id),
    listContentReports(db, viewer.id),
  ]);
  const ofKind = (kind: ContentReport["kind"]) => contentReports.filter((r) => r.kind === kind);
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
                    {report.listId ? (
                      <Link
                        href={`/u/${encodeURIComponent(report.shelfOwner ?? "")}/shelves/${report.listId}#comments`}
                      >
                        {report.shelf
                          ? t("comments.moderationOnShelf", { title: report.shelf })
                          : t("comments.moderationOnPrivateShelf")}
                      </Link>
                    ) : (
                      <Link href={`/saves/${report.saveId}#comments`}>
                        {t("comments.moderationOn", { title: report.game ?? "" })}
                      </Link>
                    )}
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
        <ContentReports reports={ofKind("review")} title={t("safety.moderationReviews")} />
        <ContentReports reports={ofKind("shelf")} title={t("safety.moderationShelves")} />
        <ContentReports reports={ofKind("profile")} title={t("safety.moderationProfiles")} />
      </div>
    </PageTransition>
  );
}

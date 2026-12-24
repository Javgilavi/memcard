import {
  type Appeal,
  type ContentReport,
  isCommunityModerator,
  listAppeals,
  listCommentReports,
  listCommunityReports,
  listContentReports,
  listSuspendedPlayers,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DecisionFacts, lasts } from "@/components/moderation/decision-facts";
import { about, recordPath } from "@/components/moderation/labels";
import { AnswerForm, TakeBackForm } from "@/components/moderation/moderator-forms";
import { Row, RowSection, Words } from "@/components/moderation/row";
import { Avatar } from "@/components/profile/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { SubmitButton } from "@/components/ui/submit-button";
import { PageTransition } from "@/components/ui/transitions";
import { communityAvailable } from "@/lib/community-availability";
import { formatRelative } from "@/lib/format";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import {
  answerAppealAction,
  moderateCommentReportAction,
  moderateContentReportAction,
  moderateReportAction,
  undoDecisionAction,
} from "./actions";

export const metadata: Metadata = { title: t("community.moderation") };
export const dynamic = "force-dynamic";

const recordLink = (handle: string) => (
  <Link href={recordPath(handle)} className="underline hover:text-signal-text">
    {t("moderation.recordOf", { handle })}
  </Link>
);

/** Who reported it and when, and its writer's record. */
function Reported({
  report,
}: {
  report: { author: string; reporterHandle: string; createdAt: Date };
}) {
  return (
    <>
      {t("comments.reportedBy", {
        handle: report.reporterHandle,
        time: formatRelative(report.createdAt),
      })}
      {" · "}
      {recordLink(report.author)}
    </>
  );
}

/** What was reported, and what it says now if it was changed since (or made private). */
function ReportedText({ reported, now }: { reported: string; now: string | null }) {
  if (reported && reported !== now)
    return (
      <>
        <Words label={t("comments.reportedText")}>{reported}</Words>
        <Words label={t("comments.nowText")}>{now ?? t("safety.nowPrivate")}</Words>
      </>
    );
  return now || reported ? <Words>{now || reported}</Words> : null;
}

/** The buttons under a report: each is a decision. */
function Decide({
  action,
  hide,
  lock = false,
}: {
  action: (data: FormData) => Promise<void>;
  hide: string;
  lock?: boolean;
}) {
  const button = { variant: "secondary", className: "px-3 py-1.5", name: "decision" } as const;
  return (
    <form action={action} className="flex flex-wrap gap-2">
      <SubmitButton {...button} value="dismiss">
        {t("community.dismiss")}
      </SubmitButton>
      <SubmitButton {...button} value="hide">
        {hide}
      </SubmitButton>
      {lock ? (
        <SubmitButton {...button} value="lock">
          {t("community.lock")}
        </SubmitButton>
      ) : null}
    </form>
  );
}

function AppealRow({ appeal }: { appeal: Appeal }) {
  return (
    <Row
      reason={appeal.reason}
      what={about(appeal.subject, appeal.handle, appeal.title)}
      foot={
        <>
          {appeal.appealedAt
            ? `${t("moderation.asked", { time: formatRelative(appeal.appealedAt) })} · `
            : null}
          {recordLink(appeal.handle)}
        </>
      }
      actions={
        <AnswerForm
          action={answerAppealAction.bind(null, appeal.id)}
          id={`answer-${appeal.id}`}
          author={appeal.handle}
        />
      }
    >
      <DecisionFacts decision={appeal} />
      {appeal.subject === "account" ? null : (
        <Words label={t("moderation.saidThen")}>{appeal.text ?? t("moderation.gone")}</Words>
      )}
      <Words label={t("moderation.theirSide")}>{appeal.appeal}</Words>
    </Row>
  );
}

const HIDE = {
  review: "safety.hideReview",
  shelf: "safety.hideShelf",
  profile: "safety.resetProfile",
} as const;

/** Where a reported review, shelf or profile is, and the title it goes by. */
function placeOf(report: ContentReport) {
  const owner = `/u/${encodeURIComponent(report.author)}`;
  if (report.kind === "review") return { href: `/saves/${report.saveId}`, title: report.game };
  if (report.kind === "shelf")
    return { href: `${owner}/shelves/${report.listId}`, title: report.title };
  return { href: owner, title: null };
}

function ContentRow({ report }: { report: ContentReport }) {
  const { href, title } = placeOf(report);
  return (
    <Row
      reason={report.reason}
      href={href}
      what={about(report.kind, report.author, title)}
      foot={<Reported report={report} />}
      actions={
        <Decide
          action={moderateContentReportAction.bind(null, report.id)}
          hide={t(HIDE[report.kind])}
        />
      }
    >
      <ReportedText reported={report.reported} now={report.now} />
      {report.kind === "profile" && (report.reportedImage || report.image) ? (
        <p className="flex flex-wrap gap-4 text-sm">
          {report.reportedImage && report.reportedImage !== report.image ? (
            <span className="flex items-center gap-2">
              <Avatar user={{ name: report.author, image: report.reportedImage }} size={40} />
              {t("safety.reportedPicture")}
            </span>
          ) : null}
          {report.image ? (
            <span className="flex items-center gap-2">
              <Avatar user={{ name: report.author, image: report.image }} size={40} />
              {t("safety.currentPicture")}
            </span>
          ) : null}
        </p>
      ) : null}
    </Row>
  );
}

/** Everything waiting for a moderator: appeals first, then reports; and who is suspended now. */
export default async function CommunityModerationPage() {
  if (!communityAvailable()) notFound();
  const viewer = await requireViewer("/community/moderation");
  const db = getDb();
  if (!(await isCommunityModerator(db, viewer.id))) notFound();
  const [appeals, reports, commentReports, contentReports, suspended] = await Promise.all([
    listAppeals(db, viewer.id),
    listCommunityReports(db, viewer.id),
    listCommentReports(db, viewer.id),
    listContentReports(db, viewer.id),
    listSuspendedPlayers(db, viewer.id),
  ]);
  const ofKind = (kind: ContentReport["kind"]) =>
    contentReports
      .filter((report) => report.kind === kind)
      .map((report) => <ContentRow key={report.id} report={report} />);
  const waiting =
    appeals.length + reports.length + commentReports.length + contentReports.length > 0;

  return (
    <PageTransition>
      <div className="mx-auto max-w-3xl space-y-10">
        <header className="space-y-2">
          <p>
            <Link href="/community" className="text-sm font-semibold text-signal-text">
              ← {t("community.title")}
            </Link>
          </p>
          <h1 className="font-display text-3xl font-bold">{t("community.moderation")}</h1>
        </header>
        {waiting ? null : (
          <EmptyState title={t("moderation.emptyTitle")} body={t("moderation.emptyBody")} />
        )}
        <RowSection title={t("moderation.appeals")}>
          {appeals.map((appeal) => (
            <AppealRow key={appeal.id} appeal={appeal} />
          ))}
        </RowSection>
        <RowSection title={t("moderation.discussions")}>
          {reports.map((report) => (
            <Row
              key={report.id}
              reason={report.reason}
              href={`/community/${report.threadId}`}
              what={about(report.replyId ? "reply" : "thread", report.author, report.threadTitle)}
              foot={<Reported report={report} />}
              actions={
                <Decide
                  action={moderateReportAction.bind(null, report.id)}
                  hide={t("community.hide")}
                  lock
                />
              }
            >
              <Words>{report.body}</Words>
            </Row>
          ))}
        </RowSection>
        <RowSection title={t("comments.moderation")}>
          {commentReports.map((report) => (
            <Row
              key={report.id}
              reason={report.reason}
              href={
                report.listId
                  ? `/u/${encodeURIComponent(report.shelfOwner ?? "")}/shelves/${report.listId}#comments`
                  : `/saves/${report.saveId}#comments`
              }
              what={
                report.listId
                  ? about("shelf_comment", report.author, report.shelf)
                  : about("comment", report.author, report.game)
              }
              foot={<Reported report={report} />}
              actions={
                <Decide
                  action={moderateCommentReportAction.bind(null, report.id)}
                  hide={t("community.hide")}
                />
              }
            >
              <ReportedText reported={report.reportedBody} now={report.body} />
            </Row>
          ))}
        </RowSection>
        <RowSection title={t("safety.moderationReviews")}>{ofKind("review")}</RowSection>
        <RowSection title={t("safety.moderationShelves")}>{ofKind("shelf")}</RowSection>
        <RowSection title={t("safety.moderationProfiles")}>{ofKind("profile")}</RowSection>
        <RowSection title={t("moderation.suspended")}>
          {suspended.map((player) => (
            <Row
              key={player.noticeId}
              reason={player.reason}
              href={`/u/${encodeURIComponent(player.handle)}`}
              what={`@${player.handle}`}
              state={lasts(player.until)}
              foot={recordLink(player.handle)}
              actions={
                <TakeBackForm action={undoDecisionAction.bind(null, player.noticeId)}>
                  {t("moderation.lift")}
                </TakeBackForm>
              }
            />
          ))}
        </RowSection>
      </div>
    </PageTransition>
  );
}

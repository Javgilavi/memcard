import { getCommunityThread, isCommunityModerator } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReplyEditor } from "@/components/community/reply-editor";
import { SpoilerTitle } from "@/components/community/spoiler-title";
import { ThreadKind, threadGame } from "@/components/community/thread-card";
import { GameCard } from "@/components/game/game-card";
import { Avatar } from "@/components/profile/avatar";
import { Spoiler } from "@/components/save/spoiler";
import Link from "@/components/ui/link";
import { PageTransition } from "@/components/ui/transitions";
import { communityAvailable } from "@/lib/community-availability";
import { formatDate } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { getViewer } from "@/lib/session";
import {
  acceptReplyAction,
  createReplyAction,
  deleteReplyAction,
  deleteThreadAction,
  reportContentAction,
  toggleBookmarkAction,
  toggleFollowAction,
  toggleHelpfulAction,
  updateReplyAction,
} from "../actions";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ reported?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (!communityAvailable()) return {};
  const thread = await getCommunityThread(getDb(), (await params).id);
  return thread ? { title: thread.hasSpoilers ? t("community.spoilerTitle") : thread.title } : {};
}

function ReportForm({ threadId, replyId }: { threadId: string; replyId: string | null }) {
  return (
    <details className="community-mini-details">
      <summary>{t("community.report")}</summary>
      <form action={reportContentAction.bind(null, threadId, replyId)}>
        <label htmlFor={`reason-${replyId ?? "thread"}`}>{t("community.reportReason")}</label>
        <select id={`reason-${replyId ?? "thread"}`} name="reason" required>
          <option value="spam">{t("community.reportSpam")}</option>
          <option value="harassment">{t("community.reportHarassment")}</option>
          <option value="spoiler">{t("community.reportSpoiler")}</option>
          <option value="other">{t("community.reportOther")}</option>
        </select>
        <button type="submit">{t("community.sendReport")}</button>
      </form>
    </details>
  );
}

export default async function ThreadPage({ params, searchParams }: Props) {
  if (!communityAvailable()) notFound();
  const { id } = await params;
  const viewer = await getViewer();
  const db = getDb();
  const thread = await getCommunityThread(db, id, viewer?.id);
  if (!thread) notFound();
  const { reported } = firstValues(await searchParams);
  const admin = viewer ? await isCommunityModerator(db, viewer.id) : false;
  const canEdit = viewer?.id === thread.authorId;

  return (
    <PageTransition>
      <article className="community-detail">
        <nav className="community-breadcrumb" aria-label="Breadcrumb">
          <Link href="/community">{t("community.title")}</Link>
          <span>/</span>
          <Link href={`/games/${thread.gameSlug}`}>{thread.gameTitle}</Link>
        </nav>
        <header className="community-detail-hero">
          <div className="community-detail-hero-cover">
            <GameCard game={threadGame(thread)} size="fill" eager />
          </div>
          <div className="community-detail-heading">
            <div className="community-thread-eyebrow">
              <ThreadKind kind={thread.kind} />
              <span className="community-game-name">{thread.gameTitle}</span>
              {thread.hasSpoilers ? (
                <span className="community-spoiler-chip">{t("community.spoilers")}</span>
              ) : null}
            </div>
            <h1>
              <SpoilerTitle title={thread.title} hidden={thread.hasSpoilers} />
            </h1>
            <div className="community-thread-meta">
              <Link href={`/u/${thread.authorHandle}`} className="community-author">
                <Avatar user={{ name: thread.authorName, image: thread.authorImage }} size={24} />
                {thread.authorName}
              </Link>
              <span aria-hidden="true">·</span>
              <time dateTime={thread.createdAt.toISOString()}>
                {formatDate(thread.createdAt, "short")}
              </time>
            </div>
          </div>
        </header>
        {reported === "1" || reported === "limited" ? (
          <p className="community-notice" role="status">
            {reported === "1" ? t("community.reported") : t("errors.rateLimited")}
          </p>
        ) : null}

        <div className="community-detail-grid">
          <div className="community-detail-main">
            <div className="community-post-body">
              <Spoiler hidden={thread.hasSpoilers}>{thread.body}</Spoiler>
            </div>
            <div className="community-post-toolbar">
              {viewer ? (
                <>
                  <form action={toggleFollowAction.bind(null, thread.id)}>
                    <button type="submit" aria-pressed={thread.following}>
                      {thread.following ? "✓" : "+"}{" "}
                      {thread.following ? t("community.unfollow") : t("community.follow")}
                    </button>
                  </form>
                  <form action={toggleBookmarkAction.bind(null, thread.id)}>
                    <button type="submit" aria-pressed={thread.bookmarked}>
                      {thread.bookmarked ? "◆" : "◇"}{" "}
                      {thread.bookmarked ? t("community.removeBookmark") : t("community.bookmark")}
                    </button>
                  </form>
                  {thread.kind === "guide" && !canEdit ? (
                    <form action={toggleHelpfulAction.bind(null, thread.id)}>
                      <button type="submit" aria-pressed={thread.helped}>
                        ✦ {thread.helped ? t("community.unhelpful") : t("community.helpful")} ·{" "}
                        {thread.helpfulCount}
                      </button>
                    </form>
                  ) : null}
                </>
              ) : null}
            </div>
            <div className="community-post-management">
              {canEdit ? (
                <>
                  <Link href={`/community/${thread.id}/edit`}>{t("community.edit")}</Link>
                  <details className="community-mini-details">
                    <summary>{t("community.delete")}</summary>
                    <form action={deleteThreadAction.bind(null, thread.id)}>
                      <button type="submit">{t("community.delete")}</button>
                    </form>
                  </details>
                </>
              ) : null}
              {viewer && !canEdit ? <ReportForm threadId={thread.id} replyId={null} /> : null}
            </div>

            <section id="replies" className="community-replies">
              <header>
                <h2>{tn("community.replies", thread.replies.length)}</h2>
                <span aria-hidden="true">▤</span>
              </header>
              {thread.replies.length === 0 ? (
                <p className="community-replies-empty">{t("community.noReplies")}</p>
              ) : null}
              <ol>
                {thread.replies.map((reply) => {
                  const ownReply = viewer?.id === reply.authorId;
                  return (
                    <li
                      key={reply.id}
                      id={`reply-${reply.id}`}
                      className={reply.isAccepted ? "is-accepted" : ""}
                    >
                      <div className="community-reply-head">
                        <Link href={`/u/${reply.authorHandle}`} className="community-author">
                          <Avatar
                            user={{ name: reply.authorName, image: reply.authorImage }}
                            size={28}
                          />
                          {reply.authorName}
                        </Link>
                        <time dateTime={reply.createdAt.toISOString()}>
                          {formatDate(reply.createdAt, "short")}
                        </time>
                      </div>
                      {reply.isAccepted ? (
                        <p className="community-accepted-chip">✓ {t("community.accepted")}</p>
                      ) : null}
                      <div className="community-reply-body">
                        <Spoiler hidden={reply.hasSpoilers}>{reply.body}</Spoiler>
                      </div>
                      <div className="community-reply-actions">
                        {viewer && thread.kind === "question" && canEdit && !reply.isAccepted ? (
                          <form action={acceptReplyAction.bind(null, thread.id, reply.id)}>
                            <button type="submit">✓ {t("community.accept")}</button>
                          </form>
                        ) : null}
                        {ownReply ? (
                          <details className="community-mini-details">
                            <summary>{t("community.edit")}</summary>
                            <ReplyEditor
                              compact
                              initial={{ body: reply.body, hasSpoilers: reply.hasSpoilers }}
                              action={updateReplyAction.bind(null, reply.id, thread.id)}
                            />
                          </details>
                        ) : null}
                        {ownReply || admin ? (
                          <details className="community-mini-details">
                            <summary>{t("community.delete")}</summary>
                            <form action={deleteReplyAction.bind(null, thread.id, reply.id)}>
                              <button type="submit">{t("community.delete")}</button>
                            </form>
                          </details>
                        ) : null}
                        {viewer && !ownReply ? (
                          <ReportForm threadId={thread.id} replyId={reply.id} />
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>

            <section className="community-join">
              <h2>{t("community.replyTitle")}</h2>
              {thread.isLocked ? (
                <p>{t("community.closed")}</p>
              ) : viewer ? (
                <ReplyEditor action={createReplyAction.bind(null, thread.id)} />
              ) : (
                <Link
                  href={`/sign-in?next=${encodeURIComponent(`/community/${thread.id}`)}`}
                  className="community-primary-button"
                >
                  {t("community.signInReply")}
                </Link>
              )}
            </section>
          </div>
          <aside className="community-detail-aside">
            <p className="community-overline">{t("community.asideOverline")}</p>
            <h2>{thread.gameTitle}</h2>
            <p>
              {t("community.asideStats", {
                replies: tn("community.replies", thread.replies.length),
                helpful: t("community.helpfulShort", { count: thread.helpfulCount }),
              })}
            </p>
            <Link href={`/community?game=${thread.gameSlug}`}>
              {t("community.allGameThreads")} ↗
            </Link>
            <div className="community-side-rule" />
            <p className="community-side-small">{t("community.asideNote")}</p>
          </aside>
        </div>
      </article>
    </PageTransition>
  );
}

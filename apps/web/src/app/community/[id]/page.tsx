import { getCommunityThread, isCommunityModerator } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReplyEditor } from "@/components/community/reply-editor";
import { SpoilerTitle } from "@/components/community/spoiler-title";
import { ThreadKind, threadGame } from "@/components/community/thread-card";
import { GameCard } from "@/components/game/game-card";
import { PlayerLink } from "@/components/profile/player-link";
import { Spoiler } from "@/components/save/spoiler";
import { ActionForm } from "@/components/ui/action-form";
import Link from "@/components/ui/link";
import { ReportForm } from "@/components/ui/report-form";
import { SignInLink } from "@/components/ui/sign-in-link";
import { PageTransition } from "@/components/ui/transitions";
import { communityAvailable } from "@/lib/community-availability";
import { formatDate } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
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

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (!communityAvailable()) return MISSING;
  const thread = await getCommunityThread(getDb(), (await params).id);
  return thread
    ? { title: thread.hasSpoilers ? t("community.spoilerTitle") : thread.title }
    : MISSING;
}

function Report({ threadId, replyId }: { threadId: string; replyId: string | null }) {
  return (
    <details className="community-report">
      <summary>{t("community.report")}</summary>
      <div>
        <ReportForm
          action={reportContentAction.bind(null, threadId, replyId)}
          id={`report-${replyId ?? "thread"}`}
        />
      </div>
    </details>
  );
}

export default async function ThreadPage({ params }: Props) {
  if (!communityAvailable()) notFound();
  const { id } = await params;
  const viewer = await getViewer();
  const db = getDb();
  const thread = await getCommunityThread(db, id, viewer?.id);
  if (!thread) notFound();
  const admin = viewer ? await isCommunityModerator(db, viewer.id) : false;
  const canEdit = viewer?.id === thread.authorId;

  return (
    <PageTransition>
      <article className="community-detail">
        <nav className="community-breadcrumb" aria-label={t("community.breadcrumb")}>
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
              <PlayerLink
                player={{
                  handle: thread.authorHandle,
                  name: thread.authorName,
                  image: thread.authorImage,
                }}
                size={24}
              />
              <span aria-hidden="true">·</span>
              <time dateTime={thread.createdAt.toISOString()}>
                {formatDate(thread.createdAt, "short")}
              </time>
            </div>
          </div>
        </header>

        <div className="community-detail-grid">
          <div className="community-detail-main">
            <div className="community-post-body">
              <Spoiler hidden={thread.hasSpoilers}>{thread.body}</Spoiler>
            </div>
            <div className="community-post-toolbar">
              {viewer ? (
                <>
                  <ActionForm action={toggleFollowAction.bind(null, thread.id)}>
                    <button type="submit" aria-pressed={thread.following}>
                      {thread.following ? "✓" : "+"}{" "}
                      {thread.following ? t("community.unfollow") : t("community.follow")}
                    </button>
                  </ActionForm>
                  <ActionForm action={toggleBookmarkAction.bind(null, thread.id)}>
                    <button type="submit" aria-pressed={thread.bookmarked}>
                      {thread.bookmarked ? "◆" : "◇"}{" "}
                      {thread.bookmarked ? t("community.removeBookmark") : t("community.bookmark")}
                    </button>
                  </ActionForm>
                  {thread.kind === "guide" && !canEdit ? (
                    <ActionForm action={toggleHelpfulAction.bind(null, thread.id)}>
                      <button type="submit" aria-pressed={thread.helped}>
                        ✦ {thread.helped ? t("community.unhelpful") : t("community.helpful")} ·{" "}
                        {thread.helpfulCount}
                      </button>
                    </ActionForm>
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
                    <ActionForm action={deleteThreadAction.bind(null, thread.id)}>
                      <button type="submit">{t("community.delete")}</button>
                    </ActionForm>
                  </details>
                </>
              ) : null}
              {viewer && !canEdit ? <Report threadId={thread.id} replyId={null} /> : null}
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
                        <PlayerLink
                          player={{
                            handle: reply.authorHandle,
                            name: reply.authorName,
                            image: reply.authorImage,
                          }}
                          size={28}
                        />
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
                          <ActionForm action={acceptReplyAction.bind(null, thread.id, reply.id)}>
                            <button type="submit">✓ {t("community.accept")}</button>
                          </ActionForm>
                        ) : null}
                        {ownReply ? (
                          <details className="community-mini-details">
                            <summary>{t("community.edit")}</summary>
                            <ReplyEditor
                              compact
                              initial={{ body: reply.body, hasSpoilers: reply.hasSpoilers }}
                              action={updateReplyAction.bind(null, reply.id, thread.id)}
                              draftName={`reply:${reply.id}`}
                            />
                          </details>
                        ) : null}
                        {ownReply || admin ? (
                          <details className="community-mini-details">
                            <summary>{t("community.delete")}</summary>
                            <ActionForm action={deleteReplyAction.bind(null, thread.id, reply.id)}>
                              <button type="submit">{t("community.delete")}</button>
                            </ActionForm>
                          </details>
                        ) : null}
                        {viewer && !ownReply ? (
                          <Report threadId={thread.id} replyId={reply.id} />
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
                <ReplyEditor
                  action={createReplyAction.bind(null, thread.id)}
                  draftName={`reply:${thread.id}`}
                />
              ) : (
                <SignInLink className="community-primary-button">
                  {t("community.signInReply")}
                </SignInLink>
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

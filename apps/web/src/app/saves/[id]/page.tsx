import { createHash } from "node:crypto";
import {
  getCommentCounts,
  getGoalProgress,
  getReviewLikes,
  getSave,
  isBlockedEitherWay,
  isCommunityModerator,
  listComments,
  type SaveDetail,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { Comments } from "@/components/comments/comments";
import { GameCard } from "@/components/game/game-card";
import { RatingBlocks } from "@/components/game/rating-blocks";
import { GoalStrip } from "@/components/goals/goal-strip";
import { RecommendButton } from "@/components/people/recommend-button";
import { PlayerLink } from "@/components/profile/player-link";
import { SessionHours } from "@/components/profile/session-hours";
import { StoryButton } from "@/components/profile/story-button";
import { NamedHere } from "@/components/save/named-here";
import { ReviewLike } from "@/components/save/review-like";
import { SessionForm } from "@/components/save/session-form";
import { SessionNote } from "@/components/save/session-note";
import { Spoiler } from "@/components/save/spoiler";
import { JsonLd } from "@/components/seo/json-ld";
import { ActionForm } from "@/components/ui/action-form";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass, Mono, SectionTitle } from "@/components/ui/primitives";
import { ReportForm } from "@/components/ui/report-form";
import { ShareButton } from "@/components/ui/share-button";
import { PageTransition } from "@/components/ui/transitions";
import { formatDate, formatMinutes } from "@/lib/format";
import { t } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { getViewer } from "@/lib/session";
import { absoluteUrl, openGraphBase } from "@/lib/site";
import { socialAvailable } from "@/lib/social-availability";
import { truncate } from "@/lib/text";
import {
  addSessionAction,
  deleteSaveAction,
  deleteSessionAction,
  reportReviewAction,
  setSessionNoteAction,
} from "./actions";

type Props = { params: Promise<{ id: string }> };

const loadSave = cache(async (id: string) => {
  if (!z.uuid().safeParse(id).success) return null;
  const viewer = await getViewer();
  return getSave(getDb(), id, { safety: socialAvailable(), viewerId: viewer?.id });
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const save = await loadSave((await params).id);
  if (!save) return MISSING;
  const title = t("share.saveText", { name: save.author.name, title: save.game.title });
  const description =
    save.review && !save.review.hasSpoilers
      ? truncate(save.review.body, 200)
      : t("share.saveDescription", { name: save.author.name, title: save.game.title });
  return {
    title,
    description,
    alternates: { canonical: `/saves/${save.id}` },
    openGraph: { ...openGraphBase, type: "article", title, description, url: `/saves/${save.id}` },
  };
}

/** A written review as schema.org data, so search results can credit its author and rating. */
function reviewData(save: NonNullable<Awaited<ReturnType<typeof loadSave>>>) {
  // Search engines only accept a review with a rating.
  if (!save.review || !save.rating) return null;
  return {
    "@context": "https://schema.org",
    "@type": "Review",
    url: absoluteUrl(`/saves/${save.id}`),
    datePublished: save.createdAt.toISOString(),
    author: {
      "@type": "Person",
      name: save.author.name,
      url: absoluteUrl(`/u/${encodeURIComponent(save.author.handle)}`),
    },
    itemReviewed: {
      "@type": "VideoGame",
      name: save.game.title,
      url: absoluteUrl(`/games/${save.game.slug}`),
    },
    reviewRating: {
      "@type": "Rating",
      ratingValue: save.rating / 2,
      bestRating: 5,
      worstRating: 0.5,
    },
    ...(save.review.hasSpoilers ? {} : { reviewBody: truncate(save.review.body, 5000) }),
  };
}

/** Changes with what the picture for stories shows, so that nobody posts an old one. */
const storyVersion = ({ author, sessions, ...save }: SaveDetail) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        author.name,
        save.rating,
        save.review,
        save.finishedOn,
        save.platform,
        sessions.map(({ minutes }) => minutes),
      ]),
    )
    .digest("hex")
    .slice(0, 10);

export default async function SavePage({ params }: Props) {
  const { id } = await params;
  const save = await loadSave(id);
  if (!save) notFound();
  const viewer = await getViewer();
  const db = getDb();
  const social = Boolean(save.review) && socialAvailable();
  const isOwner = viewer?.id === save.author.id;
  const [likes, comments, commentCounts, moderator, blocked] = social
    ? await Promise.all([
        getReviewLikes(db, [save.id], viewer?.id),
        listComments(db, { saveId: save.id }, { viewerId: viewer?.id }),
        getCommentCounts(db, { saveIds: [save.id] }),
        viewer ? isCommunityModerator(db, viewer.id) : Promise.resolve(false),
        viewer && !isOwner ? isBlockedEitherWay(db, viewer.id, save.author.id) : false,
      ])
    : [null, null, null, false, false];
  // To its owner, how finishing it left the goal of that year.
  const goal =
    isOwner && save.finishedOn && socialAvailable()
      ? await getGoalProgress(db, save.author.id, Number(save.finishedOn.slice(0, 4)))
      : null;
  const structured = reviewData(save);

  return (
    <PageTransition>
      {structured ? <JsonLd data={structured} /> : null}
      <article className="space-y-8">
        <header className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-4 sm:grid-rows-[auto_1fr]">
          <div className={isOwner ? "sm:row-span-2" : "row-span-2"}>
            <GameCard game={save.game} eager />
          </div>
          <div className="min-w-0 space-y-2">
            <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-ink-muted">
              <PlayerLink player={save.author} size={24} />
              {t("save.on")}
            </p>
            <h1 className="font-game text-3xl font-semibold sm:text-4xl">
              <Link href={`/games/${save.game.slug}`} className="hover:text-signal-text">
                {save.game.title}
              </Link>
            </h1>
            <RatingBlocks rating={save.rating} />
            <p className="flex flex-wrap gap-x-4 gap-y-1">
              {save.startedOn ? (
                <Mono>{`${t("save.startedOn")} ${formatDate(save.startedOn, "short")}`}</Mono>
              ) : null}
              {save.finishedOn ? (
                <Mono>{`${t("save.finishedOn")} ${formatDate(save.finishedOn, "short")}`}</Mono>
              ) : null}
              {save.platform ? <Mono>{save.platform}</Mono> : null}
              {save.isReplay ? <Mono>{t("save.replayBadge")}</Mono> : null}
            </p>
            {save.playedWith.length > 0 ? (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
                {t("save.playedWith.title")}
                {save.playedWith.map((person) => (
                  <PlayerLink key={person.id} player={person} size={24} />
                ))}
              </p>
            ) : null}
          </div>
          {/* Its owner has five of them: under the cover on phones, where they'd be a tall pile. */}
          <div
            className={`flex flex-wrap content-start gap-2 ${isOwner ? "max-sm:col-span-2" : "col-start-2"}`}
          >
            <ShareButton
              path={`/saves/${save.id}`}
              text={t("share.saveText", { name: save.author.name, title: save.game.title })}
            />
            {isOwner ? (
              <>
                <StoryButton
                  src={`/saves/${save.id}/story?v=${storyVersion(save)}`}
                  fileName={`memcard-${save.game.slug}.png`}
                  title={t("story.saveHeading", { title: save.game.title })}
                  alt={t("share.saveText", { name: save.author.name, title: save.game.title })}
                />
                {socialAvailable() ? (
                  <RecommendButton game={{ id: save.game.id, title: save.game.title }} />
                ) : null}
                <Link
                  href={`/saves/${save.id}/edit`}
                  className={buttonClass("secondary", "px-3 py-1.5")}
                >
                  {t("save.edit")}
                </Link>
                <ActionForm action={deleteSaveAction.bind(null, save.id)}>
                  <ConfirmButton
                    message={t("save.deleteConfirm")}
                    className={buttonClass("danger", "px-3 py-1.5")}
                  >
                    {t("save.delete")}
                  </ConfirmButton>
                </ActionForm>
              </>
            ) : null}
          </div>
        </header>

        {goal ? <GoalStrip goal={goal} handle={save.author.handle} /> : null}
        {viewer && save.playedWith.some(({ id }) => id === viewer.id) ? (
          <NamedHere save={save} viewerId={viewer.id} />
        ) : null}

        {save.review ? (
          <section className="prose-review border-l-4 border-signal pl-4">
            <Spoiler hidden={save.review.hasSpoilers && !isOwner}>{save.review.body}</Spoiler>
            {likes && !blocked ? (
              <div className="mt-3">
                <ReviewLike
                  saveId={save.id}
                  author={save.author}
                  likes={likes.get(save.id)}
                  viewer={viewer}
                />
              </div>
            ) : null}
            {social && viewer && !isOwner ? (
              <details className="mt-3 text-sm">
                <summary className="inline-flex min-h-6 cursor-pointer items-center text-ink-muted hover:text-ink">
                  {t("safety.reportReview")}
                </summary>
                <div className="mt-2">
                  <ReportForm action={reportReviewAction.bind(null, save.id)} id="report-review" />
                </div>
              </details>
            ) : null}
          </section>
        ) : isOwner && save.reviewHidden ? (
          <p role="note" className="border-l-4 border-signal pl-4 text-sm">
            {t("safety.reviewHidden")}
          </p>
        ) : null}

        {comments ? (
          <Comments
            place={{ saveId: save.id }}
            comments={comments}
            total={commentCounts?.get(save.id) ?? comments.length}
            viewer={viewer}
            ownerId={save.author.id}
            moderator={moderator}
            blocked={blocked}
          />
        ) : null}

        <section>
          <SectionTitle>{t("save.sessions")}</SectionTitle>
          {isOwner ? (
            <div className="mb-4">
              <SessionForm action={addSessionAction.bind(null, save.id)} />
            </div>
          ) : null}
          {save.sessions.length === 0 ? (
            <EmptyState title={t("save.noSessionsTitle")} body={t("save.noSessions")} />
          ) : (
            <ol className="relative space-y-4 border-l border-line pl-6">
              {save.sessions.map((s) => (
                <li key={s.id} className="relative">
                  <span
                    className="absolute top-1.5 -left-[1.9rem] size-3 bg-signal"
                    aria-hidden="true"
                  />
                  <div className="flex items-baseline gap-3">
                    <Mono>{formatDate(s.playedOn, "short")}</Mono>
                    {s.minutes ? <Mono>{formatMinutes(s.minutes)}</Mono> : null}
                    <SessionHours from={s.startedAt} to={s.endedAt} />
                    {s.source !== "manual" ? (
                      <span className="rounded-full border border-line px-2 font-mono text-[11px] text-ink-muted">
                        {s.source === "steam" ? t("save.sourceSteam") : t("save.sourceRiot")}
                      </span>
                    ) : null}
                    {isOwner ? (
                      <form
                        action={deleteSessionAction.bind(null, s.id, save.id)}
                        className="ml-auto"
                      >
                        <button
                          type="submit"
                          className="text-xs text-ink-muted underline hover:text-signal-text"
                        >
                          {t("save.deleteSession")}
                        </button>
                      </form>
                    ) : null}
                  </div>
                  {isOwner && s.source !== "riot" ? (
                    <SessionNote
                      note={s.note}
                      day={formatDate(s.playedOn, "short")}
                      save={setSessionNoteAction.bind(null, s.id, save.id)}
                    />
                  ) : s.note ? (
                    <p className="mt-1">{s.note}</p>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </section>
      </article>
    </PageTransition>
  );
}

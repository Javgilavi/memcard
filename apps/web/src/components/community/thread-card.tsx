import type { listCommunityThreads } from "@memcard/core";
import { type CardGame, GameCard } from "@/components/game/game-card";
import { PlayerLink } from "@/components/profile/player-link";
import Link from "@/components/ui/link";
import { RelativeTime } from "@/components/ui/relative-time";
import { formatRelative } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import { SpoilerTitle } from "./spoiler-title";

export type ThreadPreview = Awaited<ReturnType<typeof listCommunityThreads>>["threads"][number];

const kindLabels = {
  debate: "community.kindDebate",
  question: "community.kindQuestion",
  guide: "community.kindGuide",
  discovery: "community.kindDiscovery",
} as const;

/** The thread's game as a card: the same genre frame it has everywhere else. */
export function threadGame(thread: {
  gameSlug: string;
  gameTitle: string;
  gameCover: string | null;
  gameGenre: string | null;
  gameGoty: boolean;
  gameReleased: string | null;
}): CardGame {
  return {
    slug: thread.gameSlug,
    title: thread.gameTitle,
    coverUrl: thread.gameCover,
    primaryGenre: thread.gameGenre,
    goty: thread.gameGoty,
    firstReleasedOn: thread.gameReleased,
  };
}

export function ThreadKind({ kind }: { kind: ThreadPreview["kind"] }) {
  return <span className={`community-kind community-kind-${kind}`}>{t(kindLabels[kind])}</span>;
}

export function ThreadCard({
  thread,
  showGame = true,
}: {
  thread: ThreadPreview;
  showGame?: boolean;
}) {
  return (
    <article className="community-thread-card">
      {showGame ? (
        <div className="community-thread-cover">
          <GameCard game={threadGame(thread)} size="sm" />
        </div>
      ) : null}
      <div className="community-thread-main">
        <div className="community-thread-eyebrow">
          <ThreadKind kind={thread.kind} />
          {showGame ? (
            <Link href={`/games/${thread.gameSlug}`} className="community-game-name">
              {thread.gameTitle}
            </Link>
          ) : null}
          {thread.hasSpoilers ? (
            <span className="community-spoiler-chip">{t("community.spoilers")}</span>
          ) : null}
        </div>
        <h3 className="community-thread-title">
          <SpoilerTitle
            title={thread.title}
            href={`/community/${thread.id}`}
            hidden={thread.hasSpoilers}
          />
        </h3>
        <div className="community-thread-meta">
          <PlayerLink
            player={{
              handle: thread.authorHandle,
              name: thread.authorName,
              image: thread.authorImage,
            }}
            size={20}
          />
          <span aria-hidden="true">·</span>
          <RelativeTime date={thread.lastActivityAt.toISOString()}>
            {formatRelative(thread.lastActivityAt)}
          </RelativeTime>
          <span aria-hidden="true">·</span>
          <span>{tn("community.replies", thread.replyCount)}</span>
          {thread.kind === "guide" && thread.helpfulCount > 0 ? (
            <span>· {tn("community.helpfulCount", thread.helpfulCount)}</span>
          ) : null}
        </div>
      </div>
      <Link
        href={`/community/${thread.id}`}
        className="community-thread-arrow"
        aria-label={t("community.open", {
          title: thread.hasSpoilers ? t("community.spoilerTitle") : thread.title,
        })}
      >
        ↗
      </Link>
    </article>
  );
}

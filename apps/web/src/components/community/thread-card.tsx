import type { listCommunityThreads } from "@memcard/core";
import Image from "next/image";
import Link from "next/link";
import { Avatar } from "@/components/profile/avatar";
import { formatRelative } from "@/lib/format";
import { t } from "@/lib/i18n";
import { SpoilerTitle } from "./spoiler-title";

export type ThreadPreview = Awaited<ReturnType<typeof listCommunityThreads>>["threads"][number];

const kindLabels = {
  debate: "community.kindDebate",
  question: "community.kindQuestion",
  guide: "community.kindGuide",
  discovery: "community.kindDiscovery",
} as const;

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
        <Link
          href={`/games/${thread.gameSlug}`}
          className="community-thread-cover"
          aria-label={thread.gameTitle}
        >
          {thread.gameCover ? (
            <Image src={thread.gameCover} alt="" fill sizes="72px" className="object-cover" />
          ) : (
            <span aria-hidden="true">▣</span>
          )}
        </Link>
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
          <Link href={`/u/${thread.authorHandle}`} className="community-author">
            <Avatar user={{ name: thread.authorName, image: thread.authorImage }} size={20} />
            {thread.authorName}
          </Link>
          <span aria-hidden="true">·</span>
          <time dateTime={thread.lastActivityAt.toISOString()}>
            {formatRelative(thread.lastActivityAt)}
          </time>
          <span aria-hidden="true">·</span>
          <span>{t("community.replies", { count: thread.replyCount })}</span>
          {thread.kind === "guide" && thread.helpfulCount > 0 ? (
            <span>· {t("community.helpfulCount", { count: thread.helpfulCount })}</span>
          ) : null}
        </div>
      </div>
      <Link
        href={`/community/${thread.id}`}
        className="community-thread-arrow"
        aria-label={`Open ${thread.hasSpoilers ? t("community.spoilerTitle") : thread.title}`}
      >
        ↗
      </Link>
    </article>
  );
}

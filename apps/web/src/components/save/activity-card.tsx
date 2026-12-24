import type { FeedItem } from "@memcard/core";
import Link from "@/components/ui/link";
import { formatRelative } from "@/lib/format";
import { t } from "@/lib/i18n";
import { GameCard } from "../game/game-card";
import { RatingBlocks } from "../game/rating-blocks";
import { Avatar } from "../profile/avatar";
import { Spoiler } from "./spoiler";

/** One entry in the friends feed: who played what, how they rated it, and what they wrote. */
export function ActivityCard({ item }: { item: FeedItem }) {
  const verb = item.finishedOn
    ? item.isReplay
      ? t("feed.replayed")
      : t("feed.finished")
    : t("feed.logged");
  return (
    <article className="flex gap-4 border border-line bg-surface/90 p-4">
      <GameCard game={item.game} size="sm" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="flex flex-wrap items-center gap-x-2 text-sm">
          <Link
            href={`/u/${item.author.handle}`}
            className="flex min-h-6 items-center gap-2 font-semibold hover:text-signal-text"
          >
            <Avatar user={item.author} size={22} />
            {item.author.name}
          </Link>
          <span className="text-ink-muted">{verb}</span>
          <Link
            href={`/games/${item.game.slug}`}
            className="inline-flex min-h-6 items-center font-game hover:text-signal-text"
          >
            {item.game.title}
          </Link>
        </p>
        {item.rating ? (
          <div>
            <RatingBlocks rating={item.rating} size="sm" />
          </div>
        ) : null}
        {item.review ? (
          <div className="line-clamp-3 text-sm leading-relaxed whitespace-pre-line text-ink/90">
            <Spoiler hidden={item.review.hasSpoilers}>{item.review.body}</Spoiler>
          </div>
        ) : null}
        <Link
          href={`/saves/${item.saveId}`}
          className="inline-flex min-h-6 items-center font-mono text-xs text-ink-muted hover:text-ink"
        >
          {formatRelative(item.createdAt)}
        </Link>
      </div>
    </article>
  );
}

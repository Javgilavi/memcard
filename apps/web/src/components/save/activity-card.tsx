import type { FeedItem } from "@memcard/core";
import Link from "@/components/ui/link";
import { formatRelative } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import { namesOf } from "@/lib/names";
import { GameCard } from "../game/game-card";
import { RatingBlocks } from "../game/rating-blocks";
import { PlayerLink } from "../profile/player-link";
import { Mono } from "../ui/primitives";
import { Spoiler } from "./spoiler";

/**
 * One entry in the friends feed: who played what and with whom, how they rated it, and what they
 * wrote.
 */
export function ActivityCard({ item, viewerId }: { item: FeedItem; viewerId: string }) {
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
          <PlayerLink player={item.author} />
          <span className="text-ink-muted">{verb}</span>
          <Link
            href={`/games/${item.game.slug}`}
            className="inline-flex min-h-6 items-center font-game hover:text-signal-text"
          >
            {item.game.title}
          </Link>
          {item.playedWith.length > 0 ? (
            <span className="min-w-0 text-ink-muted">
              {t("feed.with", {
                names: namesOf(
                  item.playedWith.filter(({ id }) => id !== viewerId),
                  { withYou: item.playedWith.some(({ id }) => id === viewerId) },
                ),
              })}
            </span>
          ) : null}
        </p>
        <div className="flex flex-wrap items-center gap-x-3">
          <RatingBlocks rating={item.rating} size="sm" />
          <Link
            href={`/saves/${item.saveId}`}
            className="inline-flex min-h-6 items-center font-mono text-xs text-ink-muted hover:text-ink"
          >
            {formatRelative(item.createdAt)}
          </Link>
        </div>
        {item.review ? (
          <div className="line-clamp-3 text-sm leading-relaxed whitespace-pre-line text-ink/90">
            <Spoiler hidden={item.review.hasSpoilers}>{item.review.body}</Spoiler>
          </div>
        ) : null}
      </div>
    </article>
  );
}

/**
 * What someone logged on one day, together (core's groupFeed): a line and its covers, each with
 * its rating. Past `covers` of them, a number leads to the page with the whole feed.
 */
export function ActivityGroup({
  items,
  viewerId,
  covers = items.length,
}: {
  items: FeedItem[];
  viewerId: string;
  covers?: number;
}) {
  const [first] = items;
  if (!first) return null;
  if (items.length === 1) return <ActivityCard item={first} viewerId={viewerId} />;
  const { author } = first;
  const shown = items.length > covers ? items.slice(0, covers - 1) : items;
  const rest = items.length - shown.length;
  const count = items.length;
  return (
    <article className="space-y-3 border border-line bg-surface/90 p-4">
      <p className="flex flex-wrap items-center gap-x-2 text-sm">
        <PlayerLink player={author} />
        <span className="text-ink-muted">
          {items.every((item) => item.finishedOn)
            ? t("feed.finishedMany", { count })
            : t("feed.loggedMany", { count })}
        </span>
        <Mono>{formatRelative(first.createdAt)}</Mono>
      </p>
      <ul className="flex flex-wrap gap-2">
        {shown.map((item) => (
          <li key={item.saveId} className="space-y-1.5">
            <GameCard game={item.game} size="sm" />
            <RatingBlocks rating={item.rating} size="xs" />
          </li>
        ))}
        {rest > 0 ? (
          <li>
            <Link
              href="/feed"
              aria-label={tn("feed.moreFrom", rest, { name: author.name })}
              className="notch-sm grid aspect-[3/4] w-14 place-items-center bg-ink/5 font-mono text-sm font-semibold hover:bg-ink/10 hover:text-signal-text"
            >
              +{rest}
            </Link>
          </li>
        ) : null}
      </ul>
    </article>
  );
}

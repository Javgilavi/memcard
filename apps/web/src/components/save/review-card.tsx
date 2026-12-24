import type { ReactNode } from "react";
import Link from "@/components/ui/link";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { GameCard } from "../game/game-card";
import { RatingBlocks } from "../game/rating-blocks";
import { Avatar } from "../profile/avatar";
import { Spoiler } from "./spoiler";

export interface ReviewCardData {
  saveId: string;
  rating: number | null;
  body: string;
  hasSpoilers: boolean;
  createdAt: Date;
  author: { id: string; handle: string; name: string; image: string | null };
  game?: { slug: string; title: string; coverUrl: string | null };
}

export function ReviewCard({
  review,
  showGame = false,
  like,
  comments = 0,
}: {
  review: ReviewCardData;
  showGame?: boolean;
  /** The like control, when likes are on. */
  like?: ReactNode;
  /** How many comments it has, when comments are on. */
  comments?: number;
}) {
  return (
    <article className="flex h-full gap-4 border border-line bg-surface/90 p-4 transition hover:border-ink-muted/50">
      {showGame && review.game ? <GameCard game={review.game} size="sm" /> : null}
      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {showGame && review.game ? (
            <Link href={`/games/${review.game.slug}`} className="font-game hover:text-signal-text">
              {review.game.title}
            </Link>
          ) : null}
          <Link
            href={`/u/${review.author.handle}`}
            className="flex items-center gap-2 font-semibold text-ink-muted hover:text-ink"
          >
            <Avatar user={review.author} size={22} />
            {review.author.name}
          </Link>
          <RatingBlocks rating={review.rating} size="sm" />
        </header>
        <div className="mt-2 line-clamp-6 text-[0.95rem] leading-relaxed whitespace-pre-line">
          <Spoiler hidden={review.hasSpoilers}>{review.body}</Spoiler>
        </div>
        <div className="mt-2 flex items-center gap-3">
          <Link
            href={`/saves/${review.saveId}`}
            className="font-mono text-xs text-ink-muted hover:text-ink"
          >
            {formatDate(review.createdAt, "short")}
          </Link>
          {like}
          {comments > 0 ? (
            <Link
              href={`/saves/${review.saveId}#comments`}
              className="inline-flex min-h-6 items-center font-mono text-xs text-ink-muted hover:text-ink"
            >
              {comments === 1 ? t("comments.countOne") : t("comments.count", { count: comments })}
            </Link>
          ) : null}
        </div>
      </div>
    </article>
  );
}

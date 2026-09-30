import Link from "next/link";
import { formatDate } from "@/lib/format";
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
  author: { handle: string; name: string; image: string | null };
  game?: { slug: string; title: string; coverUrl: string | null };
}

export function ReviewCard({
  review,
  showGame = false,
}: {
  review: ReviewCardData;
  showGame?: boolean;
}) {
  return (
    <article className="flex h-full gap-4 border border-line bg-surface/90 p-4 transition hover:border-ink-muted/50">
      {showGame && review.game ? <GameCard game={review.game} size="sm" /> : null}
      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {showGame && review.game ? (
            <Link
              href={`/games/${review.game.slug}`}
              className="font-display font-bold hover:text-signal-text"
            >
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
        <Link
          href={`/saves/${review.saveId}`}
          className="mt-2 inline-block font-mono text-xs text-ink-muted hover:text-ink"
        >
          {formatDate(review.createdAt, "short")}
        </Link>
      </div>
    </article>
  );
}

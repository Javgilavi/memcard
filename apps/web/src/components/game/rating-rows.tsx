import type { GameSummary, RatingTier } from "@memcard/core";
import { formatBlocks } from "@memcard/core/ratings";
import type { ReactNode } from "react";
import Link from "@/components/ui/link";
import { t, tn } from "@/lib/i18n";
import { GameCard } from "./game-card";
import { RatingBlocks } from "./rating-blocks";

/**
 * A player's games in rows, from the rating they like most down, like a tier list that makes itself.
 * `rest` is a last row for the ones without a rating.
 */
export function RatingRows({
  tiers,
  rest,
  moreHref,
  heading = "h2",
}: {
  tiers: RatingTier[];
  rest?: { label: string; total: number; games: GameSummary[] };
  /** Where the "+12" of a rating leads. Without it, it only says how many more there are. */
  moreHref?: (rating: number) => string;
  /** The level of the rows' own headings: one below whatever comes before them. */
  heading?: "h2" | "h3";
}) {
  return (
    <ol className="border border-line bg-surface">
      {tiers.map(({ rating, total, games }) => (
        <Row
          key={rating}
          games={games}
          more={total - games.length}
          href={moreHref?.(rating)}
          moreLabel={t("ratings.moreLabel", { blocks: formatBlocks(rating) })}
          label={
            // What the row holds, in a colour that fades with the rating.
            <Label tint={rating / 10} count={total} heading={heading}>
              <span
                aria-hidden="true"
                className="font-display text-2xl leading-none font-bold sm:text-4xl"
              >
                {formatBlocks(rating)}
              </span>
              <RatingBlocks rating={rating} size="xs" />
            </Label>
          }
        />
      ))}
      {rest && rest.total > 0 ? (
        <Row
          games={rest.games}
          more={rest.total - rest.games.length}
          label={
            <Label tint={0} count={rest.total} heading={heading}>
              <span className="text-sm leading-tight font-semibold">{rest.label}</span>
            </Label>
          }
        />
      ) : null}
    </ol>
  );
}

function Row({
  label,
  games,
  more,
  href,
  moreLabel,
}: {
  label: ReactNode;
  games: GameSummary[];
  more: number;
  href?: string;
  moreLabel?: string;
}) {
  const box =
    "notch-sm flex min-h-16 flex-1 items-center justify-center border border-line bg-paper font-mono text-sm font-semibold";
  return (
    <li className="grid grid-cols-[4rem_minmax(0,1fr)] border-line not-last:border-b sm:grid-cols-[7rem_minmax(0,1fr)]">
      {label}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(3.5rem,1fr))] gap-2 p-2 sm:grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] sm:gap-3 sm:p-3">
        {games.map((game) => (
          <li key={game.id}>
            <GameCard game={game} size="tile" />
          </li>
        ))}
        {more > 0 ? (
          <li className="flex">
            {href ? (
              <Link
                href={href}
                aria-label={moreLabel}
                className={`${box} hover:border-signal hover:text-signal-text`}
              >
                {t("ratings.more", { count: more })}
              </Link>
            ) : (
              <span className={box}>{t("ratings.more", { count: more })}</span>
            )}
          </li>
        ) : null}
      </ul>
    </li>
  );
}

/** It stays in sight along a tall row. */
function Label({
  tint,
  count,
  heading: Heading,
  children,
}: {
  tint: number;
  count: number;
  heading: "h2" | "h3";
  children: ReactNode;
}) {
  return (
    <div className="relative border-r border-line">
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-signal/20"
        style={{ opacity: tint }}
      />
      <div className="sticky top-(--header) flex flex-col items-center gap-1 px-1 py-5 text-center sm:py-9">
        <Heading className="flex flex-col items-center gap-1">{children}</Heading>
        <span className="font-mono text-[11px]">{tn("ratings.games", count)}</span>
      </div>
    </div>
  );
}

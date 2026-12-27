import type { YearInReview } from "@memcard/core";
import { GameCard } from "@/components/game/game-card";
import { RatingRows } from "@/components/game/rating-rows";
import { t } from "@/lib/i18n";
import { yearGames } from "@/lib/wrapped";

/** From this many ratings, the games stand in rows, like a tier list. */
const ROWS_FROM = 6;
/** With fewer ratings, this many covers on a wall. */
const WALL = 12;

/** Every game of a year or a month: in rows by rating, or on a wall when few have one. */
export function PlayedShelf({
  title,
  games,
}: {
  title: string;
  games: Pick<YearInReview, "tiers" | "unrated">;
}) {
  const { tiers, unrated } = games;
  const rated = tiers.reduce((sum, tier) => sum + tier.total, 0);
  return (
    <section>
      <h2 className="mb-3 font-display text-xl font-bold">{title}</h2>
      {rated >= ROWS_FROM || rated + unrated.total > WALL ? (
        <RatingRows
          tiers={tiers}
          rest={{ label: t(rated > 0 ? "wrapped.alsoPlayed" : "wrapped.played"), ...unrated }}
          heading="h3"
        />
      ) : (
        <ul className="appear grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
          {yearGames(games).map((game) => (
            <li key={game.id}>
              <GameCard game={game} size="fill" showStore={false} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

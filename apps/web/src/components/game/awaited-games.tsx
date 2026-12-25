import type { GameSummary } from "@memcard/core";
import { formatDaysAhead } from "@/lib/format";
import { t } from "@/lib/i18n";
import { GameCard } from "./game-card";
import { GameRow } from "./game-row";
import { ReleaseDay } from "./release-day";

/** Games on your wishlist or queue about to come out, or just out, and how long is left. */
export function AwaitedGames({ games, today }: { games: GameSummary[]; today: string }) {
  if (games.length === 0) return null;
  return (
    <GameRow title={t("home.awaited")}>
      {games.map(({ firstReleasedOn: day, ...game }) => (
        <li key={game.id} className="snap-start">
          <GameCard game={{ ...game, firstReleasedOn: day }} />
          <p className="mt-2 text-center text-sm font-semibold first-letter:uppercase">
            {!day || day < today
              ? t("home.awaitedNow")
              : day === today
                ? t("home.awaitedToday")
                : formatDaysAhead(day, today)}
          </p>
          {day && day > today ? <ReleaseDay date={day} /> : null}
        </li>
      ))}
    </GameRow>
  );
}

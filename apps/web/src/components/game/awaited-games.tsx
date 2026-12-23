import type { GameSummary } from "@memcard/core";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { GameCard } from "./game-card";
import { GameRow } from "./game-row";

/** Games on your wishlist or queue about to come out, or just out, with their dates. */
export function AwaitedGames({ games, today }: { games: GameSummary[]; today: string }) {
  if (games.length === 0) return null;
  return (
    <GameRow title={t("home.awaited")}>
      {games.map((game) => (
        <li key={game.id} className="snap-start">
          <GameCard game={game} />
          <p className="mt-2 text-center font-mono text-xs text-ink-muted">
            {game.firstReleasedOn && game.firstReleasedOn > today
              ? t("home.awaitedOut", { date: formatDate(game.firstReleasedOn, "short") })
              : t("home.awaitedNow")}
          </p>
        </li>
      ))}
    </GameRow>
  );
}

import type { GameSummary } from "@memcard/core";
import { formatWeekday } from "@/lib/format";
import { GameToCome, type Wishes } from "../game/game-to-come";

/**
 * Games day by day, soonest first, each under its day as on a wall calendar. One line goes over the
 * games of a day, from its number to the last of them.
 */
export function ReleaseDays({
  games,
  wishes,
  eager = 0,
}: {
  games: GameSummary[];
  wishes: Wishes;
  /** How many of the first covers load at once. */
  eager?: number;
}) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-6 min-[420px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
      {games.map((game, i) => {
        const day = game.firstReleasedOn ?? "";
        const sameDay = day === games[i - 1]?.firstReleasedOn;
        return (
          <li key={game.id}>
            <time
              dateTime={day}
              className={`mb-3 flex h-8 items-baseline gap-2 border-b-2 border-ink-muted ${
                // Over the gap too, so that the line isn't cut between two games of a day.
                sameDay ? "-ml-4" : ""
              }`}
            >
              {sameDay ? null : (
                <span aria-hidden="true">
                  <span className="font-display text-2xl leading-none font-bold">
                    {Number(day.slice(8))}
                  </span>{" "}
                  <span className="font-mono text-xs text-ink-muted uppercase">
                    {formatWeekday(day, "short")}
                  </span>
                </span>
              )}
              <span className="sr-only">{formatWeekday(day, "long")}</span>
            </time>
            <GameToCome game={game} wishes={wishes} eager={i < eager} showDay={false} />
          </li>
        );
      })}
    </ul>
  );
}

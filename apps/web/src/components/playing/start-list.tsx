"use client";

import type { GameToLog } from "@memcard/core"; // type-only: erased, so no server code reaches the client
import { t } from "@/lib/i18n";
import { MiniCard } from "../game/game-card";
import { SearchBox } from "../layout/search-box";
import { PlayIcon, StartTimer, useStartTimer } from "./start-timer";

/** Which game to start the clock on: one tap for those they're in the middle of, or any other. */
export function StartList({ games }: { games: GameToLog[] }) {
  const { start } = useStartTimer();
  return (
    <div className="mt-6 space-y-4">
      {games.length > 0 ? (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {games.map((game) => (
            <li key={game.id}>
              <StartTimer
                gameId={game.id}
                className="flex w-full items-center gap-3 border border-line bg-surface p-2 pr-4 text-left transition hover:border-signal hover:text-signal-text"
              >
                <MiniCard game={game} className="w-11" />
                <span className="min-w-0 flex-1 truncate font-semibold">{game.title}</span>
                <PlayIcon className="size-4 shrink-0" />
              </StartTimer>
            </li>
          ))}
        </ul>
      ) : null}
      <SearchBox
        onPick={(game) => start(game.id)}
        label={t("playing.other")}
        inputId="playing-search"
      />
    </div>
  );
}

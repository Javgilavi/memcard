import type { Suggestion } from "@memcard/core";
import { t } from "@/lib/i18n";
import { becauseOf } from "@/lib/suggestions";
import { GameCard } from "./game-card";
import { GameRow } from "./game-row";

/** The home page's few games picked for the player, each with the reason underneath. */
export function PickedForYou({ picked }: { picked: Suggestion[] }) {
  if (picked.length === 0) return null;
  return (
    <GameRow title={t("forYou.homeTitle")} href="/for-you">
      {picked.map(({ game, because }) => (
        <li key={game.id} className="w-32 shrink-0 snap-start sm:w-36">
          <GameCard game={game} />
          <p className="mt-2 line-clamp-2 text-xs text-ink-muted">{becauseOf(because)}</p>
        </li>
      ))}
    </GameRow>
  );
}

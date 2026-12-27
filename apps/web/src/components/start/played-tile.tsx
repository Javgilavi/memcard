import type { GameSummary } from "@memcard/core";
import { t } from "@/lib/i18n";
import { GameCard } from "../game/game-card";

/** A cover to tap: played, or not. `known`: it's in their library already, so it stays ticked. */
export function PlayedTile({
  game,
  played,
  known = false,
  size = "pick",
  onChange,
  eager,
}: {
  game: GameSummary;
  played: boolean;
  known?: boolean;
  /** `tile` where there are many. */
  size?: "pick" | "tile";
  onChange: (played: boolean) => void;
  eager: boolean;
}) {
  const ticked = played || known;
  return (
    <label
      className={`relative block rounded-sm outline-offset-3 transition-transform has-focus-visible:outline-3 has-focus-visible:outline-ink ${known ? "" : "cursor-pointer outline-signal has-checked:outline-3 active:scale-97"}`}
    >
      <input
        type="checkbox"
        aria-label={t("start.played", { title: game.title })}
        checked={ticked}
        disabled={known}
        onChange={(event) => onChange(event.target.checked)}
        className="sr-only"
      />
      <GameCard game={game} size={size} link={false} showStore={false} eager={eager} />
      {ticked ? (
        <span
          aria-hidden="true"
          className={`absolute -top-2 -right-2 grid size-7 place-items-center rounded-full ${known ? "bg-ink text-paper" : "bg-signal text-on-signal"}`}
        >
          <svg
            viewBox="0 0 16 16"
            className="size-4"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
          >
            <path d="M3 8.5l3.2 3.2L13 5" strokeWidth="2.2" />
          </svg>
        </span>
      ) : null}
    </label>
  );
}

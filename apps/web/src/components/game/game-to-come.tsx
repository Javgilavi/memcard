import type { LibraryStatus } from "@memcard/core";
import type { ReactNode } from "react";
import { type CardGame, GameCard } from "./game-card";
import { ReleaseDay } from "./release-day";
import { WishButton } from "./wish-button";

/** The status the reader gave each game to come, by its id. Null for visitors. */
export type Wishes = Record<string, LibraryStatus> | null;

/** A game to come: its card, when it's out (unless what's around it says so) and a way to wish for it. */
export function GameToCome({
  game,
  wishes,
  size = "fill",
  eager = false,
  showDay = true,
  within,
  children,
}: {
  game: CardGame & { id: string };
  wishes: Wishes;
  size?: "md" | "fill";
  eager?: boolean;
  showDay?: boolean;
  /** The series it's shown under. */
  within?: string;
  /** Why it's here, say. */
  children?: ReactNode;
}) {
  return (
    <>
      <GameCard game={game} size={size} eager={eager} within={within} />
      {showDay && game.firstReleasedOn ? <ReleaseDay date={game.firstReleasedOn} /> : null}
      {children}
      <WishButton
        gameId={game.id}
        title={game.title}
        status={wishes ? (wishes[game.id] ?? null) : undefined}
      />
    </>
  );
}

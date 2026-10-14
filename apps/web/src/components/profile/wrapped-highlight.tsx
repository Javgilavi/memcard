import type { ReactNode } from "react";
import type { CardGame } from "@/components/game/game-card";
import { GameCard } from "@/components/game/game-card";

/** One highlight of the year: a label, the game's card and a line about it. */
export function WrappedHighlight({
  label,
  game,
  hint,
  children,
}: {
  label: string;
  game?: CardGame | null;
  hint?: string;
  children?: ReactNode;
}) {
  return (
    <section className="notch flex flex-col border border-line bg-surface p-4">
      {/* The label comes first for screen readers too; the card names the game, so the big title is for the eye only. */}
      <h3 className="mb-3 font-mono text-xs tracking-widest text-signal-text uppercase">{label}</h3>
      <div className="flex gap-4">
        {game ? <GameCard game={game} size="sm" showStore={false} /> : null}
        <div className="min-w-0 space-y-1">
          {game ? (
            <p
              aria-hidden="true"
              className="font-game text-xl leading-tight font-semibold break-words"
            >
              {game.title}
            </p>
          ) : null}
          {children}
          {hint ? <p className="text-sm text-ink-muted">{hint}</p> : null}
        </div>
      </div>
    </section>
  );
}

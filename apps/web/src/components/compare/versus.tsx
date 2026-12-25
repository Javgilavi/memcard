import type { ReactNode } from "react";
import { t } from "@/lib/i18n";
import { Avatar } from "../profile/avatar";
import { MatchBlocks } from "./match-blocks";

interface Player {
  name: string;
  image: string | null;
}

/** Two players face to face with how alike their tastes are between them, or a question mark. */
export function Versus({
  title,
  player,
  viewer,
  percent,
  children,
}: {
  title: string;
  player: Player;
  /** Null for a visitor, who has no card yet. */
  viewer: Player | null;
  percent: number | null;
  children: ReactNode;
}) {
  const face = "size-16! min-[380px]:size-18! sm:size-24!";
  return (
    <header className="notch border border-line bg-surface px-4 py-8 text-center sm:px-10">
      <p className="font-mono text-xs tracking-widest text-signal-text uppercase">
        {t("compare.kicker")}
      </p>
      <h1 className="mt-2 text-2xl font-bold text-balance sm:text-3xl">{title}</h1>
      <div className="mt-6 flex items-center justify-center gap-3 sm:gap-8">
        <Avatar user={player} size={96} className={face} named />
        <p className="min-w-24 font-display text-5xl leading-none font-bold tracking-tight text-signal-text tabular-nums min-[380px]:text-6xl sm:min-w-44 sm:text-8xl">
          {percent === null ? <span aria-hidden="true">?</span> : t("compare.percent", { percent })}
        </p>
        {viewer ? (
          <Avatar user={viewer} size={96} className={face} named />
        ) : (
          <span
            aria-hidden="true"
            className={`notch-sm inline-block shrink-0 border-2 border-dashed border-ink-muted/50 ${face}`}
          />
        )}
      </div>
      {percent === null ? null : (
        <div className="mt-6">
          <MatchBlocks percent={percent} />
        </div>
      )}
      <div className="mt-5 flex flex-col items-center gap-4">{children}</div>
    </header>
  );
}

import type { YearSummary } from "@memcard/core";
import { MiniCard } from "@/components/game/game-card";
import Link from "@/components/ui/link";
import { artFirst } from "@/lib/cover-image";
import { t } from "@/lib/i18n";
import { wrappedPath, yearNumbers } from "@/lib/wrapped";
import { buttonClass } from "../ui/primitives";
import { Strip, StripText } from "./strip";

/** Around New Year, a player's year in games: how much there was of it, and the page that tells it. */
export function WrappedStrip({ wrapped, handle }: { wrapped: YearSummary; handle: string }) {
  const { year } = wrapped;
  const covers = artFirst(wrapped.covers).slice(0, 3);
  return (
    <Strip
      label={t("wrapped.homeTitle", { year })}
      closing={{ strip: "wrapped", value: String(year), label: t("wrapped.homeClose") }}
    >
      {covers.length === 3 ? (
        <span aria-hidden="true" className="hidden shrink-0 min-[360px]:flex">
          {covers.map((game, i) => (
            <span
              key={game.id}
              className="-ml-4 first:ml-0"
              style={{ transform: `rotate(${(i - 1) * 6}deg)`, zIndex: 3 - i }}
            >
              <MiniCard game={game} className="w-8" />
            </span>
          ))}
        </span>
      ) : null}
      <StripText title={t("wrapped.homeTitle", { year })} body={yearNumbers(wrapped)} />
      <Link
        href={wrappedPath(handle, year)}
        aria-label={t("wrapped.homeOpen")}
        className={buttonClass("primary", "shrink-0 px-3 py-1.5")}
      >
        {t("wrapped.homeAction")}
      </Link>
    </Strip>
  );
}

import type { MonthSummary } from "@memcard/core";
import { MiniCard } from "@/components/game/game-card";
import Link from "@/components/ui/link";
import { artFirst } from "@/lib/cover-image";
import { t } from "@/lib/i18n";
import { monthName, playedMonthPath } from "@/lib/months";
import { yearNumbers } from "@/lib/wrapped";
import { buttonClass } from "../ui/primitives";
import { Strip, StripText } from "./strip";

/** In the first days of a month, a player's last one: how much there was of it, and its page. */
export function MonthStrip({ review, handle }: { review: MonthSummary; handle: string }) {
  const { month, days } = review;
  const covers = artFirst([...new Map(days.map(({ game }) => [game.id, game])).values()]).slice(
    0,
    3,
  );
  return (
    <Strip
      label={t("month.homeTitle", { month: monthName(month) })}
      closing={{ strip: "month", value: month, label: t("month.homeClose") }}
    >
      {covers.length > 0 ? (
        <span aria-hidden="true" className="hidden shrink-0 min-[360px]:flex">
          {covers.map((game) => (
            <span key={game.id} className="-ml-4 first:ml-0">
              <MiniCard game={game} className="w-8" />
            </span>
          ))}
        </span>
      ) : null}
      <StripText
        title={t("month.homeTitle", { month: monthName(month) })}
        body={yearNumbers(review)}
      />
      <Link
        href={playedMonthPath(handle, month)}
        aria-label={t("month.homeOpen", { month: monthName(month) })}
        className={buttonClass("primary", "shrink-0 px-3 py-1.5")}
      >
        {t("wrapped.homeAction")}
      </Link>
    </Strip>
  );
}

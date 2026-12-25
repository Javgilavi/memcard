import { dailyAsks } from "@memcard/core";
import { Strip, StripText } from "@/components/home/strip";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";

/** Today's puzzle, on Home, until the player finishes it or closes this for the day. */
export function DailyBanner({ day }: { day: string }) {
  const asks = dailyAsks(day);
  return (
    <Strip
      label={t("nav.daily")}
      closing={{ strip: "daily", value: day, label: t("home.dailyClose") }}
      className="daily-banner"
    >
      <span aria-hidden="true" className="daily-banner-block font-game">
        ?
      </span>
      <StripText title={t(`home.dailyAsks.${asks}`)} body={t(`home.dailyHow.${asks}`)} />
      <Link href="/daily" className={buttonClass("primary", "shrink-0 px-3 py-1.5")}>
        {t("home.dailyPlay")}
      </Link>
    </Strip>
  );
}

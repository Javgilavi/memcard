import { monthPath } from "@/lib/calendar";
import { formatMonthShort } from "@/lib/format";
import { t } from "@/lib/i18n";
import { TabNav } from "../ui/tab-nav";

/**
 * The calendar's months: what's next, last month and those with something to come. In a month long
 * gone, the others of its year. The past isn't linked further than that: crawlers would walk back
 * through fifty years of it. TimeMachine takes people there.
 */
export function MonthNav({
  months,
  current,
  today,
}: {
  /** Those with games around now, and how many each has. */
  months: { month: string; games: number }[];
  /** The month on the page, or null for what's next. */
  current: string | null;
  today: string;
}) {
  const around = !current || months.some(({ month }) => month === current);
  const year = current?.slice(0, 4) ?? "";
  const shown: { month: string; games?: number }[] = around
    ? months
    : Array.from({ length: 12 }, (_, i) => ({
        month: `${year}-${String(i + 1).padStart(2, "0")}`,
      }));
  return (
    <TabNav
      label={t("calendar.months")}
      variant="pill"
      items={[
        { href: "/releases", label: t("calendar.next"), active: !current },
        ...shown
          .filter(({ month }) => around || month <= today.slice(0, 7))
          .map(({ month, games }, i) => ({
            href: monthPath(month),
            // The year where it changes.
            label: formatMonthShort(month, month.endsWith("-01") || (!around && i === 0)),
            active: month === current,
            count: games,
          })),
      ]}
    />
  );
}

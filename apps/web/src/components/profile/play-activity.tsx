import Link from "@/components/ui/link";
import { formatMinutes, formatMonth } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import { playedMonthPath } from "@/lib/months";
import { ActivityTip } from "./activity-tip";

/** Weeks shown; phones leave out the oldest few so each day stays big enough to touch. */
export const ACTIVITY_WEEKS = 26;
const PHONE_WEEKS = 20;
const DAY = 86_400_000;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

/** The Monday the calendar starts on, for a calendar that ends with `today`'s week. */
export function activityStart(today: string) {
  const time = Date.parse(today);
  const monday = time - ((new Date(time).getUTCDay() + 6) % 7) * DAY;
  return iso(monday - (ACTIVITY_WEEKS - 1) * 7 * DAY);
}

/** 0 (nothing) to 4 (three hours or more). A session without a length still counts as play. */
function level(minutes: number, sessions: number) {
  if (sessions === 0) return 0;
  return minutes < 45 ? 1 : minutes < 90 ? 2 : minutes < 180 ? 3 : 4;
}

/**
 * The days someone played, as a calendar: a column per week, darker for
 * longer. Hovering or touching a day names it; the table below has every
 * month for keyboards and screen readers.
 */
export function PlayActivity({
  days,
  today,
  handle,
}: {
  days: { day: string; minutes: number; sessions: number }[];
  today: string;
  /** Whose days they are: each month leads to their page about it. */
  handle: string;
}) {
  const byDay = new Map(days.map((d) => [d.day, d]));
  const start = Date.parse(activityStart(today));
  const weeks = Array.from({ length: ACTIVITY_WEEKS }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => iso(start + (w * 7 + d) * DAY)).filter((d) => d <= today),
  );
  const months = new Map<string, { minutes: number; days: number }>();
  for (const d of days) {
    const month = months.get(d.day.slice(0, 7)) ?? { minutes: 0, days: 0 };
    months.set(d.day.slice(0, 7), { minutes: month.minutes + d.minutes, days: month.days + 1 });
  }
  const total = days.reduce((sum, d) => sum + d.minutes, 0);

  return (
    <div className="space-y-3">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <strong className="font-display text-2xl">
          {total > 0 ? formatMinutes(total) : tn("activity.days", days.length)}
        </strong>
        <span className="text-sm text-ink-muted">
          {total > 0
            ? t("activity.over", { days: tn("activity.days", days.length) })
            : t("activity.lately")}
        </span>
      </p>
      <ActivityTip>
        <div className="flex gap-[3px]" aria-hidden="true">
          {weeks.map((week, w) => (
            <div
              key={week[0]}
              className={`activity-week flex-1 flex-col gap-[3px] ${w < ACTIVITY_WEEKS - PHONE_WEEKS ? "hidden sm:flex" : "flex"}`}
              style={{ "--week": w } as React.CSSProperties}
            >
              {week.map((day) => {
                const played = byDay.get(day);
                return (
                  <span
                    key={day}
                    data-day={day}
                    data-minutes={played?.minutes}
                    data-level={level(played?.minutes ?? 0, played?.sessions ?? 0)}
                    className="activity-day"
                  />
                );
              })}
            </div>
          ))}
        </div>
      </ActivityTip>
      <div className="flex items-start justify-between gap-4">
        <details className="text-sm">
          <summary className="inline-flex min-h-6 cursor-pointer items-center text-ink-muted hover:text-ink">
            {t("activity.byMonth")}
          </summary>
          <table className="mt-2 text-left">
            <tbody>
              {[...months.entries()].reverse().map(([month, sum]) => (
                <tr key={month} className="border-b border-line">
                  <th scope="row" className="py-1 pr-6 font-normal">
                    <Link href={playedMonthPath(handle, month)} className="hover:underline">
                      {formatMonth(month)}
                    </Link>
                  </th>
                  <td className="py-1 pr-6 font-mono">{tn("activity.days", sum.days)}</td>
                  <td className="py-1 text-right font-mono">{formatMinutes(sum.minutes) || "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
        <p
          className="flex min-h-6 items-center gap-1 font-mono text-[11px] text-ink-muted"
          aria-hidden="true"
        >
          {t("activity.less")}
          {[0, 1, 2, 3, 4].map((step) => (
            <span key={step} data-level={step} className="activity-day w-2.5" />
          ))}
          {t("activity.more")}
        </p>
      </div>
    </div>
  );
}

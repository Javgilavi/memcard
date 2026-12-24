import type { PlayWeek } from "@memcard/core";
import Link from "@/components/ui/link";
import { formatDate, formatMinutes } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import { GameCard } from "../game/game-card";
import { SectionTitle } from "../ui/primitives";

const weekday = new Intl.DateTimeFormat("en", { weekday: "narrow", timeZone: "UTC" });

function comparison(minutes: number, last: number) {
  // A week without lengths can't be compared.
  if (last === 0 || minutes === 0) return null;
  const change = minutes - last;
  // Within ten minutes it's the same week, not a trend.
  if (Math.abs(change) < 10) return t("week.same");
  return t(change > 0 ? "week.more" : "week.less", { time: formatMinutes(Math.abs(change)) });
}

/** The player's own week on Home: a bar per day and the games it went to. Nothing without play. */
export function PlayWeekCard({ week, handle }: { week: PlayWeek; handle: string }) {
  if (week.sessions === 0) return null;
  const most = Math.max(60, ...week.days.map((d) => d.minutes));
  const versus = comparison(week.minutes, week.lastWeekMinutes);
  return (
    <section>
      <SectionTitle
        action={
          <Link
            href={`/u/${encodeURIComponent(handle)}/diary?view=sessions`}
            className="text-sm font-semibold text-signal-text hover:underline"
          >
            {t("week.sessions")} →
          </Link>
        }
      >
        {t("week.title")}
      </SectionTitle>
      <div className="grid gap-6 border border-line bg-surface p-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:p-5 lg:grid-cols-[auto_18rem_minmax(0,1fr)] lg:gap-10">
        <div>
          <p className="font-display text-4xl font-bold">
            {week.minutes > 0 ? formatMinutes(week.minutes) : tn("week.count", week.sessions)}
          </p>
          <p className="text-sm text-ink-muted">
            {week.minutes > 0 ? tn("week.count", week.sessions) : null}
          </p>
          {versus ? <p className="mt-1 text-sm">{versus}</p> : null}
        </div>
        <ol className="flex h-28 items-stretch gap-2">
          {week.days.map((d, i) => (
            <li
              key={d.day}
              aria-hidden={d.day > week.today || undefined}
              className="flex flex-1 flex-col items-center gap-1"
            >
              <span className="sr-only">
                {`${formatDate(d.day, "short")}: ${d.sessions ? formatMinutes(d.minutes) || tn("week.count", d.sessions) : t("activity.none")}`}
              </span>
              <span
                aria-hidden="true"
                title={`${formatDate(d.day, "short")} · ${formatMinutes(d.minutes) || (d.sessions ? tn("week.count", d.sessions) : t("activity.none"))}`}
                className="flex w-full flex-1 items-end"
              >
                <span
                  className={`week-bar block w-full rounded-t-[3px] ${d.sessions ? "bg-signal" : "bg-ink/10"}`}
                  style={
                    {
                      height: d.sessions ? `${Math.max(8, (d.minutes / most) * 100)}%` : "3px",
                      "--bar": i,
                    } as React.CSSProperties
                  }
                />
              </span>
              <span
                aria-hidden="true"
                className={`font-mono text-[11px] ${d.day === week.today ? "font-bold text-ink" : "text-ink-muted"}`}
              >
                {weekday.format(new Date(d.day))}
              </span>
            </li>
          ))}
        </ol>
        <ul className="flex flex-wrap gap-x-6 gap-y-3 sm:col-span-2 lg:col-span-1">
          {week.games.map((game) => (
            <li key={game.id} className="flex items-center gap-3">
              <GameCard game={game} size="sm" link={false} />
              <div>
                <Link
                  href={`/games/${game.slug}`}
                  className="font-game text-[15px] hover:text-signal-text"
                >
                  {game.title}
                </Link>
                {game.minutes > 0 ? (
                  <p className="font-mono text-xs text-ink-muted">{formatMinutes(game.minutes)}</p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

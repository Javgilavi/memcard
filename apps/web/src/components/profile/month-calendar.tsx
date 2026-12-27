import type { PlayedDay } from "@memcard/core";
import { MiniCard } from "@/components/game/game-card";
import Link from "@/components/ui/link";
import { formatDay, formatMinutes } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import { calendarOf } from "@/lib/months";

const WEEK = ["M", "T", "W", "T", "F", "S", "S"];
/** How wide a day's card is, at most: a seventh of the calendar. */
const CARD = "(min-width: 640px) 90px, 53px";

function describe({ day, game, finished, minutes, others }: PlayedDay) {
  return [
    `${formatDay(new Date(day))}: ${game.title}`,
    finished ? t("month.dayFinished") : null,
    others > 0 ? tn("month.dayOthers", others) : null,
    formatMinutes(minutes) || null,
  ]
    .filter(Boolean)
    .join(", ");
}

/** A month as a calendar, from Monday, with the game of each day on it. */
export function MonthCalendar({ month, days }: { month: string; days: PlayedDay[] }) {
  const calendar = calendarOf(month);
  const played = new Map(days.map((one) => [one.day, one]));
  return (
    <section aria-label={t("month.calendar")} className="max-w-xl">
      <div aria-hidden="true" className="mb-1 grid grid-cols-7 gap-1 sm:gap-1.5">
        {WEEK.map((letter, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: always the same seven
          <span key={i} className="text-center font-mono text-[11px] text-ink-muted">
            {letter}
          </span>
        ))}
      </div>
      <ol className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {calendar.days.map((day, i) => {
          const one = played.get(day);
          return (
            <li
              key={day}
              aria-hidden={one ? undefined : true}
              style={i === 0 ? { gridColumnStart: calendar.before + 1 } : undefined}
            >
              {one ? (
                <Link
                  href={`/games/${one.game.slug}`}
                  className="group relative block transition-transform hover:-translate-y-0.5"
                >
                  <span className="sr-only">{describe(one)}</span>
                  <MiniCard game={one.game} className="w-full" sizes={CARD} />
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-0 bg-paper px-1 font-mono text-[10px] leading-4 sm:text-xs sm:leading-5"
                  >
                    {i + 1}
                  </span>
                  {one.finished ? (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 bottom-0 grid size-4 place-items-center bg-signal text-on-signal sm:size-5"
                    >
                      <Check className="size-3 sm:size-3.5" />
                    </span>
                  ) : null}
                </Link>
              ) : (
                <span className="block aspect-[3/4] border border-line px-1 font-mono text-[10px] leading-4 text-ink-muted sm:text-xs sm:leading-5">
                  {i + 1}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {days.some((one) => one.finished) ? (
        <p
          aria-hidden="true"
          className="mt-2 flex items-center gap-1.5 font-mono text-[11px] text-ink-muted"
        >
          <span className="grid size-4 place-items-center bg-signal text-on-signal">
            <Check className="size-3" />
          </span>
          {t("month.legendFinished")}
        </p>
      ) : null}
    </section>
  );
}

function Check({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 12 12"
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M2.5 6.5l2.5 2.5 4.5-6" />
    </svg>
  );
}

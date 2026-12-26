import type { DailyInCalendar, DailyResult } from "@memcard/core";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { ProgressBar } from "@/components/ui/progress-bar";
import { earlierDaily } from "@/lib/earlier-daily";
import { formatDay, formatMonth } from "@/lib/format";
import { t, tn } from "@/lib/i18n";

type Asks = DailyInCalendar["asks"];

const WEEK = ["M", "T", "W", "T", "F", "S", "S"];

/** What a puzzle asks for, in pixels: five letters, a picture, or lines of text. */
function AsksIcon({ asks }: { asks: Asks }) {
  return (
    <svg viewBox="0 0 12 10" fill="currentColor" aria-hidden="true" className="daily-asks">
      {asks === "word" ? (
        <path d="M0 3h2v4H0zm2.5 0h2v4h-2zM5 3h2v4H5zm2.5 0h2v4h-2zM10 3h2v4h-2z" />
      ) : asks === "cover" ? (
        <path d="M0 0h12v10H0zm1 1v6h1V6h1V5h1V4h1v1h1v1h1V5h1V4h1v1h1v1h1V1zm1 1h2v2H2z" />
      ) : (
        <path d="M0 1h12v1H0zm0 3h9v1H0zm0 3h11v1H0z" />
      )}
    </svg>
  );
}

const ASKS = ["word", "cover", "game"] as const;

function Day({ day, asks, result }: DailyInCalendar & { result?: DailyResult }) {
  const what = { date: formatDay(new Date(day)), asks: t(`daily.past.asks.${asks}`) };
  const [state, label, score] = !result
    ? ["is-new", t("daily.past.day.new", what), null]
    : result.solved === null
      ? ["is-started", t("daily.past.day.started", what), `${result.tries}…`]
      : result.solved
        ? ["is-solved", tn("daily.past.day.solved", result.tries, what), `${result.tries}/6`]
        : ["is-missed", t("daily.past.day.failed", what), "X/6"];
  return (
    <Link href={`/daily/${day}`} className={`daily-day ${state}`}>
      <span className="sr-only">{label}</span>
      <span aria-hidden="true" className="daily-day-number">
        {Number(day.slice(8))}
      </span>
      {score ? (
        <span aria-hidden="true" className="daily-day-score">
          {score}
        </span>
      ) : (
        <AsksIcon asks={asks} />
      )}
    </Link>
  );
}

/** A month as a calendar, from Monday. Days without a puzzle, or not yet, are only their number. */
function Month({
  month,
  days,
  results,
}: {
  month: string;
  days: Map<string, Asks>;
  results: Map<string, DailyResult>;
}) {
  const [year = 0, number = 0] = month.split("-").map(Number);
  const before = (new Date(Date.UTC(year, number - 1, 1)).getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const all = Array.from({ length }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  const finished = all.filter((day) => (results.get(day)?.solved ?? null) !== null).length;
  return (
    <section aria-labelledby={`month-${month}`}>
      <h2 id={`month-${month}`} className="mb-2 flex items-baseline justify-between gap-3">
        <span className="text-xl font-bold">{formatMonth(month)}</span>
        {finished > 0 ? (
          <span className="font-mono text-xs font-normal text-ink-muted">
            {t("daily.past.progress", {
              count: finished,
              total: all.filter((day) => days.has(day)).length,
            })}
          </span>
        ) : null}
      </h2>
      <div aria-hidden="true" className="daily-month mb-1">
        {WEEK.map((letter, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: always the same seven
          <span key={i} className="text-center font-mono text-[11px] text-ink-muted">
            {letter}
          </span>
        ))}
      </div>
      <ol className="daily-month">
        {all.map((day, i) => {
          const asks = days.get(day);
          return (
            <li
              key={day}
              aria-hidden={asks ? undefined : true}
              style={i === 0 ? { gridColumnStart: before + 1 } : undefined}
            >
              {asks ? (
                <Day day={day} asks={asks} result={results.get(day)} />
              ) : (
                <span className="daily-day is-none">
                  <span className="daily-day-number">{i + 1}</span>
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Every puzzle there has been, month by month, and how the reader did in each. */
export function DailyMonths({
  days,
  results,
}: {
  /** The latest first. */
  days: DailyInCalendar[];
  results: DailyResult[];
}) {
  const [latest, first] = [days[0], days.at(-1)];
  if (!latest || !first) return null;
  const asks = new Map(days.map((one) => [one.day, one.asks] as const));
  const done = new Map(results.map((one) => [one.day, one]));
  const months = [...new Set(days.map(({ day }) => day.slice(0, 7)))];
  const finished = results.filter(({ solved }) => solved !== null).length;
  const next = earlierDaily(latest.day, first.day, results);
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        {next ? (
          <Link href={`/daily/${next}`} className={buttonClass("primary")}>
            {t("daily.past.another", { date: formatDay(new Date(next)) })}
          </Link>
        ) : (
          <p className="font-semibold">{t("daily.past.allDone")}</p>
        )}
        {finished > 0 ? (
          <div className="min-w-40 flex-1 space-y-1">
            <p className="text-sm text-ink-muted">
              {t("daily.past.progress", { count: finished, total: days.length })}
            </p>
            <ProgressBar done={finished} total={days.length} />
          </div>
        ) : null}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-muted">
        {ASKS.map((one) => (
          <li key={one} className="flex items-center gap-1.5">
            <AsksIcon asks={one} />
            {t(`daily.past.asks.${one}`)}
          </li>
        ))}
        {finished > 0 ? (
          <li>
            <span className="font-mono">3/6</span> {t("daily.past.scoreHint")}
          </li>
        ) : null}
      </ul>
      <div className="grid gap-x-8 gap-y-8 sm:grid-cols-2">
        {months.map((month) => (
          <Month key={month} month={month} days={asks} results={done} />
        ))}
      </div>
    </div>
  );
}

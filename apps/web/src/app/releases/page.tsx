import {
  type GameSummary,
  listCalendarMonths,
  listComingUp,
  listMostAwaited,
  listStatusesSince,
  parseMonth,
  suggestToCome,
  utcDay,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CalendarPage } from "@/components/calendar/calendar-page";
import { ReleaseDays } from "@/components/calendar/release-days";
import { EAGER_IN_ROW } from "@/components/game/game-card";
import { GameRow } from "@/components/game/game-row";
import { GameToCome } from "@/components/game/game-to-come";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionTitle } from "@/components/ui/primitives";
import { monthPath } from "@/lib/calendar";
import { formatMonth } from "@/lib/format";
import { t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { getViewer } from "@/lib/session";
import { openGraphBase } from "@/lib/site";
import { socialAvailable } from "@/lib/social-availability";
import { becauseOf } from "@/lib/suggestions";

type Search = { year?: string; month?: string };

const title = t("calendar.title");
const description = t("calendar.description");

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/releases" },
  openGraph: { ...openGraphBase, title, description, url: "/releases" },
};

/** Fewer than these don't make a row, unless one is the next of a series the player plays. */
const FEW = 3;

/**
 * The release calendar: the next games of the series the player plays and those most like the ones
 * they love, those people wait for most, then what's next, day by day.
 */
export default async function ReleasesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const today = utcDay();
  const { year, month } = firstValues(await searchParams);
  if (year && month) {
    const chosen = parseMonth(`${year}-${month}`, today);
    redirect(chosen ? monthPath(chosen) : "/releases");
  }
  const db = getDb();
  const viewer = await getViewer();
  const [months, awaited, next, wishes, picked] = await Promise.all([
    listCalendarMonths(db, today),
    listMostAwaited(db, today, 18),
    listComingUp(db, today, 60),
    viewer ? listStatusesSince(db, viewer.id, today) : null,
    viewer
      ? suggestToCome(db, viewer.id, today, { limit: 12, safety: socialAvailable() })
      : Promise.resolve([]),
  ]);
  const hasPicked = picked.length >= FEW || picked.some((pick) => "series" in pick);
  const byMonth = new Map<string, GameSummary[]>();
  for (const game of next) {
    const its = game.firstReleasedOn?.slice(0, 7) ?? "";
    byMonth.set(its, [...(byMonth.get(its) ?? []), game]);
  }

  return (
    <CalendarPage
      title={title}
      lead={t("calendar.lead")}
      path="/releases"
      months={months}
      current={null}
      today={today}
    >
      {hasPicked ? (
        <GameRow title={t("forYou.homeTitle")}>
          {picked.map(({ game, ...why }, i) => (
            <li key={game.id} className="flex w-32 shrink-0 snap-start flex-col sm:w-36">
              <GameToCome game={game} wishes={wishes} size="md" eager={i < EAGER_IN_ROW}>
                <p className="mt-1 line-clamp-2 text-center text-xs text-ink-muted">
                  {"series" in why
                    ? t("calendar.nextIn", { series: why.series.name })
                    : becauseOf(why.because)}
                </p>
              </GameToCome>
            </li>
          ))}
        </GameRow>
      ) : null}
      {awaited.length > 0 ? (
        <GameRow title={t("calendar.awaited")}>
          {awaited.map((game, i) => (
            <li key={game.id} className="w-32 shrink-0 snap-start sm:w-36">
              <GameToCome
                game={game}
                wishes={wishes}
                size="md"
                eager={!hasPicked && i < EAGER_IN_ROW}
              />
            </li>
          ))}
        </GameRow>
      ) : null}
      {next.length === 0 ? (
        <EmptyState title={t("calendar.emptyTitle")} body={t("calendar.emptyBody")} />
      ) : (
        [...byMonth].map(([its, games]) => (
          <section key={its}>
            <SectionTitle>{formatMonth(its)}</SectionTitle>
            <ReleaseDays games={games} wishes={wishes} />
          </section>
        ))
      )}
    </CalendarPage>
  );
}

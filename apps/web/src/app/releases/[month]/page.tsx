import { listCalendarMonths, listPlayedAmong, listStatusesSince } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarPage } from "@/components/calendar/calendar-page";
import { ReleaseDays } from "@/components/calendar/release-days";
import { GameGrid } from "@/components/game/game-card";
import { EmptyState } from "@/components/ui/empty-state";
import { monthPath } from "@/lib/calendar";
import { formatMonth } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { getViewer } from "@/lib/session";
import { openGraphBase } from "@/lib/site";
import { loadMonth } from "./load";

type Props = { params: Promise<{ month: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await loadMonth((await params).month);
  if (!found) return MISSING;
  const month = formatMonth(found.month);
  const title = t("calendar.monthTitle", { month });
  const names = found.games.slice(0, 3).map((game) => game.title);
  const description =
    names.length === 3
      ? t(found.past ? "calendar.pastDescription" : "calendar.monthDescription", {
          month,
          games: names.join(", "),
        })
      : t("calendar.description");
  const url = monthPath(found.month);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { ...openGraphBase, title, description, url },
    // Nothing to read in an empty month.
    ...(found.total === 0 ? { robots: { index: false } } : {}),
  };
}

/** A month's games: day by day from this one on, the best known first in the past. */
export default async function MonthPage({ params }: Props) {
  const found = await loadMonth((await params).month);
  if (!found) notFound();
  const { month, past, today, games, total } = found;
  const db = getDb();
  const viewer = await getViewer();
  const [months, wishes, played] = await Promise.all([
    listCalendarMonths(db, today),
    viewer && !past ? listStatusesSince(db, viewer.id, `${month}-01`) : null,
    viewer && past
      ? listPlayedAmong(
          db,
          viewer.id,
          games.map((game) => game.id),
        )
      : undefined,
  ]);
  const byDay = games.toSorted((a, b) =>
    (a.firstReleasedOn ?? "").localeCompare(b.firstReleasedOn ?? ""),
  );
  const howMany =
    total > games.length
      ? t("calendar.someOf", { shown: games.length, total })
      : tn("calendar.count", total);
  const lead = total === 0 ? null : past ? howMany : `${howMany} ${t("calendar.wishHint")}`;

  return (
    <CalendarPage
      title={t("calendar.monthTitle", { month: formatMonth(month) })}
      lead={lead}
      path={monthPath(month)}
      months={months}
      current={month}
      today={today}
    >
      {total === 0 ? (
        <EmptyState
          title={t(past ? "calendar.emptyPastTitle" : "calendar.emptyTitle")}
          body={t(past ? "calendar.emptyPastBody" : "calendar.emptyBody")}
        />
      ) : past ? (
        <GameGrid games={games} played={played} datesAfter={month} />
      ) : (
        <ReleaseDays games={byDay} wishes={wishes} eager={6} />
      )}
    </CalendarPage>
  );
}

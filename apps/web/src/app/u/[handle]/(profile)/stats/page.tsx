import {
  formatAverage,
  formatBlocks,
  getUserStats,
  listWrappedYears,
  wrappedYearToShow,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FirstGames } from "@/components/game/first-games";
import { RateNudge } from "@/components/game/rate-nudge";
import { BarList, ColumnChart, StatTile } from "@/components/profile/stat-charts";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { t, tn } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { getViewer } from "@/lib/session";
import { countViewerToRate } from "@/lib/to-rate";
import { wrappedPath } from "@/lib/wrapped";
import { loadProfile } from "../../load";

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await loadProfile((await params).handle);
  return profile ? { title: t("stats.title", { name: profile.name }) } : MISSING;
}

/** Fills gaps so a year with no games shows as an empty column rather than disappearing. */
function continuousYears(rows: { year: number; count: number }[]) {
  if (rows.length === 0) return [];
  const first = rows[0]?.year ?? 0;
  const last = rows.at(-1)?.year ?? first;
  return Array.from({ length: last - first + 1 }, (_, i) => {
    const year = first + i;
    return { label: String(year), value: rows.find((r) => r.year === year)?.count ?? 0 };
  });
}

export default async function StatsPage({ params }: Props) {
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const isMe = (await getViewer())?.id === profile.id;
  const [stats, wrappedYears, toRate] = await Promise.all([
    getUserStats(getDb(), profile.id),
    listWrappedYears(getDb(), profile.id),
    isMe ? countViewerToRate(profile.id) : 0,
  ]);
  const wrappedYear = wrappedYearToShow(wrappedYears);
  const { totals } = stats;
  const hours = Math.round(totals.minutes / 6) / 10;

  return (
    <PageTransition>
      <div className="space-y-6">
        <h2 className="sr-only">{t("stats.title", { name: profile.name })}</h2>
        {totals.saves === 0 ? (
          <EmptyState
            title={t("stats.emptyTitle")}
            body={t(isMe ? "stats.emptyMine" : "stats.emptyBody")}
            action={isMe ? <FirstGames toRate={toRate} /> : undefined}
          />
        ) : (
          <>
            {/* Wrapped, for the latest year with games, or the one that just ended. */}
            {wrappedYear ? (
              <section className="notch flex flex-wrap items-center justify-between gap-4 border border-line bg-surface px-5 py-4">
                <div className="min-w-0">
                  <p className="font-mono text-xs tracking-widest text-signal-text uppercase">
                    {t("wrapped.kicker")}
                  </p>
                  <p className="font-display text-xl font-bold">
                    {t("wrapped.statsBanner", { name: profile.name, year: wrappedYear })}
                  </p>
                  <p className="text-sm text-ink-muted">{t("wrapped.statsBannerBody")}</p>
                </div>
                <Link
                  href={wrappedPath(profile.handle, wrappedYear)}
                  className={buttonClass("primary")}
                >
                  {t("wrapped.statsBannerCta")}
                </Link>
              </section>
            ) : null}
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatTile
                label={t("stats.games")}
                value={totals.games}
                hint={tn("stats.savesHint", totals.saves)}
              />
              <StatTile label={t("stats.finished")} value={totals.finished} />
              <StatTile
                label={t("stats.hours")}
                value={hours}
                hint={tn("stats.sessionsHint", totals.sessions)}
              />
              <StatTile
                label={t("stats.average")}
                value={formatAverage(totals.ratingAvg) ?? "–"}
                hint={tn("stats.ratedHint", totals.rated)}
              />
            </dl>
            <RateNudge count={toRate} />
            <div className="grid gap-4 md:grid-cols-2">
              {/* A library imported without dates has no years yet. */}
              {stats.byYear.length > 0 ? (
                <ColumnChart
                  title={t("stats.byYear")}
                  unit={t("stats.unitGames")}
                  data={continuousYears(stats.byYear)}
                />
              ) : null}
              <ColumnChart
                title={t("stats.ratings")}
                unit={t("stats.unitRatings")}
                action={
                  totals.rated > 0 ? (
                    <Link
                      href={`/u/${encodeURIComponent(profile.handle)}/ratings`}
                      className="text-sm font-semibold text-signal-text hover:underline"
                    >
                      {t("ratings.seeAll")}
                    </Link>
                  ) : null
                }
                data={stats.histogram.map((value, i) => ({
                  label: formatBlocks(i + 1),
                  detail: t("stats.blocks", { blocks: formatBlocks(i + 1) }),
                  value,
                }))}
              />
              {stats.byGenre.length > 0 ? (
                <BarList
                  title={t("stats.byGenre")}
                  unit={t("stats.unitGames")}
                  data={stats.byGenre.map((g) => ({ label: g.name, value: g.count }))}
                />
              ) : null}
              {stats.byPlatform.length > 0 ? (
                <BarList
                  title={t("stats.byPlatform")}
                  unit={t("stats.unitGames")}
                  data={stats.byPlatform.map((p) => ({ label: p.name, value: p.count }))}
                />
              ) : null}
              {stats.bySeries.length > 0 ? (
                <BarList
                  title={t("stats.bySeries")}
                  unit={t("stats.unitGames")}
                  data={stats.bySeries.map((series) => ({
                    label: series.name,
                    value: series.played,
                    href: `/series/${series.slug}`,
                  }))}
                />
              ) : null}
              {stats.byStudio.length > 0 ? (
                <BarList
                  title={t("stats.byStudio")}
                  unit={t("stats.unitGames")}
                  data={stats.byStudio.map((studio) => ({
                    label: studio.name,
                    value: studio.games,
                    href: `/studios/${studio.slug}`,
                  }))}
                />
              ) : null}
            </div>
          </>
        )}
      </div>
    </PageTransition>
  );
}

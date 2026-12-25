import {
  formatAverage,
  formatBlocks,
  getGoalProgress,
  getYearInReview,
  isWrappedYear,
  listWrappedYears,
} from "@memcard/core";
import { genreStyle } from "@memcard/core/genres";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GameCard } from "@/components/game/game-card";
import { RatingBlocks } from "@/components/game/rating-blocks";
import { GoalStrip } from "@/components/goals/goal-strip";
import { ProfileBar } from "@/components/profile/profile-bar";
import { StartYours } from "@/components/profile/start-yours";
import { ColumnChart, StatTile } from "@/components/profile/stat-charts";
import { WrappedHighlight } from "@/components/profile/wrapped-highlight";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { ShareButton } from "@/components/ui/share-button";
import { PageTransition, TAB_TRANSITION } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { openGraphBase } from "@/lib/site";
import { socialAvailable } from "@/lib/social-availability";
import { loadProfile } from "../../load";

type Props = { params: Promise<{ handle: string; year: string }> };

async function load(params: Props["params"]) {
  const { handle, year: raw } = await params;
  const year = Number(raw);
  if (!/^\d{4}$/.test(raw) || !isWrappedYear(year)) return null;
  const profile = await loadProfile(handle);
  return profile ? { profile, year } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await load(params);
  if (!found) return {};
  return {
    title: t("wrapped.title", { name: found.profile.name, year: found.year }),
    description: t("wrapped.description", { name: found.profile.name, year: found.year }),
    alternates: {
      canonical: `/u/${encodeURIComponent(found.profile.handle)}/wrapped/${found.year}`,
    },
    openGraph: {
      ...openGraphBase,
      title: t("wrapped.shareText", { name: found.profile.name, year: found.year }),
      description: t("wrapped.description", { name: found.profile.name, year: found.year }),
      url: `/u/${encodeURIComponent(found.profile.handle)}/wrapped/${found.year}`,
    },
  };
}

const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Date(Date.UTC(2000, i, 1)).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }),
);
const MONTHS_LONG = Array.from({ length: 12 }, (_, i) =>
  new Date(Date.UTC(2000, i, 1)).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" }),
);

const hoursOf = (minutes: number) => Math.round(minutes / 6) / 10;

/**
 * Wrapped: a player's year in games, made to be screenshotted and shared.
 * Public like the rest of the profile.
 */
export default async function WrappedPage({ params }: Props) {
  const found = await load(params);
  if (!found) notFound();
  const { profile, year } = found;
  const db = getDb();
  const [viewer, wrapped, years, goal] = await Promise.all([
    getViewer(),
    getYearInReview(db, profile.id, year),
    listWrappedYears(db, profile.id),
    socialAvailable() ? getGoalProgress(db, profile.id, year) : null,
  ]);
  const base = `/u/${encodeURIComponent(profile.handle)}/wrapped`;
  // A busiest month only when one clearly stands out.
  const peak = Math.max(...wrapped.byMonth);
  const busiest =
    peak >= 2 && wrapped.byMonth.filter((n) => n === peak).length === 1
      ? wrapped.byMonth.indexOf(peak)
      : -1;
  // The same game twice says less than one highlight.
  const mostPlayed =
    wrapped.mostPlayed && wrapped.mostPlayed.id !== wrapped.favourite?.id
      ? wrapped.mostPlayed
      : null;
  const otherYears = years.some((y) => y !== year);
  const genre = wrapped.topGenre ? genreStyle(wrapped.topGenre.slug) : null;

  return (
    <PageTransition>
      <article className="space-y-6 sm:space-y-8">
        <ProfileBar profile={profile} />
        <header className="notch relative overflow-hidden border border-line bg-surface px-6 py-8 sm:px-10">
          <p className="font-mono text-xs tracking-widest text-signal-text uppercase">
            {t("wrapped.kicker")}
          </p>
          <h1>
            <span
              aria-hidden="true"
              className="mt-2 block font-display text-6xl leading-none font-bold tracking-tight text-signal-text sm:text-8xl"
            >
              {year}
            </span>
            <span className="mt-3 block text-xl font-bold">
              {t("wrapped.title", { name: profile.name, year })}
            </span>
          </h1>
          {wrapped.saves > 0 ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-3">
              <p className="text-ink-muted">
                {wrapped.minutes > 0
                  ? t("wrapped.summary", {
                      games: wrapped.games,
                      finished: wrapped.finished,
                      hours: hoursOf(wrapped.minutes),
                    })
                  : t("wrapped.summaryNoHours", {
                      games: wrapped.games,
                      finished: wrapped.finished,
                    })}
              </p>
              <ShareButton
                path={`${base}/${year}`}
                text={t("wrapped.shareText", { name: profile.name, year })}
              />
            </div>
          ) : null}
          {otherYears ? (
            <nav aria-label={t("wrapped.years")} className="mt-5 flex flex-wrap gap-2">
              {years.map((y) => (
                <Link
                  key={y}
                  href={`${base}/${y}`}
                  scroll={false}
                  transitionTypes={TAB_TRANSITION}
                  aria-current={y === year ? "page" : undefined}
                  className={buttonClass(
                    y === year ? "primary" : "secondary",
                    "px-3 py-1 font-mono text-xs",
                  )}
                >
                  {y}
                </Link>
              ))}
            </nav>
          ) : null}
        </header>

        {wrapped.saves === 0 ? (
          <EmptyState
            title={t("wrapped.emptyTitle", { year })}
            body={t("wrapped.emptyBody")}
            action={
              <Link href="/games" className={buttonClass("secondary")}>
                {t("home.heroBrowse")}
              </Link>
            }
          />
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatTile label={t("wrapped.games")} value={wrapped.games} />
              <StatTile label={t("wrapped.finished")} value={wrapped.finished} />
              <StatTile
                label={t("wrapped.hours")}
                value={wrapped.minutes > 0 ? hoursOf(wrapped.minutes) : "–"}
              />
              <StatTile
                label={t("wrapped.average")}
                value={formatAverage(wrapped.ratingAvg) ?? "–"}
                hint={wrapped.ratingAvg !== null ? t("wrapped.averageHint") : undefined}
              />
            </dl>

            {goal ? <GoalStrip goal={goal} handle={profile.handle} /> : null}

            <div className="appear grid gap-4 md:grid-cols-2">
              {wrapped.favourite ? (
                <WrappedHighlight
                  label={t("wrapped.favourite")}
                  game={wrapped.favourite}
                  hint={t("wrapped.favouriteHint", {
                    blocks: formatBlocks(wrapped.favourite.rating),
                  })}
                >
                  <RatingBlocks rating={wrapped.favourite.rating} size="sm" />
                </WrappedHighlight>
              ) : null}
              {mostPlayed ? (
                <WrappedHighlight
                  label={t("wrapped.mostPlayed")}
                  game={mostPlayed}
                  hint={t("wrapped.mostPlayedHint", { hours: hoursOf(mostPlayed.minutes) })}
                />
              ) : null}
              {wrapped.topGenre && genre ? (
                <WrappedHighlight
                  label={t("wrapped.topGenre")}
                  hint={t("wrapped.topGenreHint", { count: wrapped.topGenre.count })}
                >
                  <p
                    className="inline-block rounded-sm px-3 py-1 font-game text-2xl font-semibold"
                    style={{ background: genre.frame, color: genre.onFrame }}
                  >
                    {wrapped.topGenre.name}
                  </p>
                </WrappedHighlight>
              ) : null}
              {wrapped.topPlatform ? (
                <WrappedHighlight
                  label={t("wrapped.topPlatform")}
                  hint={t("wrapped.topPlatformHint", { count: wrapped.topPlatform.count })}
                >
                  <p className="font-game text-2xl font-semibold">{wrapped.topPlatform.name}</p>
                </WrappedHighlight>
              ) : null}
              {wrapped.firstGame ? (
                <WrappedHighlight label={t("wrapped.firstGame")} game={wrapped.firstGame} />
              ) : null}
            </div>

            <ColumnChart
              title={
                busiest >= 0
                  ? `${t("wrapped.byMonth")} · ${t("wrapped.busiest", { month: MONTHS_LONG[busiest] ?? "" })}`
                  : t("wrapped.byMonth")
              }
              unit={t("wrapped.unitGames")}
              data={wrapped.byMonth.map((value, i) => ({
                label: MONTHS[i] ?? "",
                detail: MONTHS_LONG[i],
                value,
              }))}
            />

            {wrapped.covers.length > 0 ? (
              <section>
                <h2 className="mb-3 font-display text-xl font-bold">{t("wrapped.wall")}</h2>
                <ul className="appear grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                  {wrapped.covers.map((game) => (
                    <li key={game.id}>
                      <GameCard game={game} size="fill" showStore={false} />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        )}
        {viewer ? null : <StartYours text={t("wrapped.startYours")} />}
      </article>
    </PageTransition>
  );
}

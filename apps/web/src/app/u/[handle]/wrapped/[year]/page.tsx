import {
  formatAverage,
  formatBlocks,
  getYearInReview,
  isWrappedYear,
  listFollowedYears,
  listWrappedYears,
  listYearGoals,
  utcDay,
  type YearInReview,
} from "@memcard/core";
import { genreStyle } from "@memcard/core/genres";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GameCard } from "@/components/game/game-card";
import { RateNudge } from "@/components/game/rate-nudge";
import { RatingBlocks } from "@/components/game/rating-blocks";
import { RatingRows } from "@/components/game/rating-rows";
import { GoalInvite } from "@/components/goals/goal-invite";
import { GoalStrip } from "@/components/goals/goal-strip";
import { FollowedYears } from "@/components/profile/followed-years";
import { ProfileBar } from "@/components/profile/profile-bar";
import { StartYours } from "@/components/profile/start-yours";
import { ColumnChart, StatTile } from "@/components/profile/stat-charts";
import { StoryButton } from "@/components/profile/story-button";
import { WrappedHighlight } from "@/components/profile/wrapped-highlight";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { ShareButton } from "@/components/ui/share-button";
import { PageTransition, TAB_TRANSITION } from "@/components/ui/transitions";
import { goalPath, goalYearToSet, inGoalSeason } from "@/lib/goals";
import { t } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { getViewer } from "@/lib/session";
import { openGraphBase } from "@/lib/site";
import { socialAvailable } from "@/lib/social-availability";
import { countViewerToRate } from "@/lib/to-rate";
import { hoursOf, wrappedPath, yearGames, yearNumbers } from "@/lib/wrapped";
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
  if (!found) return MISSING;
  return {
    title: t("wrapped.title", { name: found.profile.name, year: found.year }),
    description: t("wrapped.description", { name: found.profile.name, year: found.year }),
    alternates: { canonical: wrappedPath(found.profile.handle, found.year) },
    openGraph: {
      ...openGraphBase,
      title: t("wrapped.shareText", { name: found.profile.name, year: found.year }),
      description: t("wrapped.description", { name: found.profile.name, year: found.year }),
      url: wrappedPath(found.profile.handle, found.year),
    },
  };
}

const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Date(Date.UTC(2000, i, 1)).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }),
);
const MONTHS_LONG = Array.from({ length: 12 }, (_, i) =>
  new Date(Date.UTC(2000, i, 1)).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" }),
);

/** From this many ratings, the year's games stand in rows, like a tier list. */
const ROWS_FROM = 6;
/** With fewer ratings, this many covers on a wall. */
const WALL = 12;

/**
 * Wrapped: a player's year in games, made to be screenshotted and shared.
 * Public like the rest of the profile.
 */
export default async function WrappedPage({ params }: Props) {
  const found = await load(params);
  if (!found) notFound();
  const { profile, year } = found;
  const db = getDb();
  const viewer = await getViewer();
  const isMe = viewer?.id === profile.id;
  const social = socialAvailable();
  const [wrapped, years, goals, followed, toRate] = await Promise.all([
    getYearInReview(db, profile.id, year),
    listWrappedYears(db, profile.id),
    social ? listYearGoals(db, profile.id) : [],
    viewer ? listFollowedYears(db, viewer.id, year, { safety: social }) : [],
    isMe ? countViewerToRate(viewer.id) : 0,
  ]);
  const friends = followed.filter(({ user }) => user.id !== profile.id);
  const goal = goals.find((g) => g.year === year);
  // Around New Year, a year in games leads to the next one.
  const today = utcDay();
  const nextGoal =
    isMe && social && inGoalSeason(today) && !goals.some((g) => g.year === goalYearToSet(today))
      ? goalYearToSet(today)
      : null;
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
  const before = (numberOf: (year: NonNullable<YearInReview["before"]>) => number) => {
    const value = wrapped.before ? numberOf(wrapped.before) : 0;
    return value > 0 ? t("wrapped.before", { value, year: year - 1 }) : undefined;
  };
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
              <p className="text-ink-muted">{yearNumbers(wrapped)}</p>
              <div className="flex flex-wrap gap-3">
                <ShareButton
                  path={wrappedPath(profile.handle, year)}
                  text={t("wrapped.shareText", { name: profile.name, year })}
                />
                {isMe ? (
                  <StoryButton
                    src={`${wrappedPath(profile.handle, year)}/story?v=${storyVersion(wrapped)}`}
                    fileName={`memcard-${year}.png`}
                    title={t("wrapped.storyHeading", { year })}
                    alt={t("wrapped.title", { name: profile.name, year })}
                  />
                ) : viewer ? (
                  <Link
                    href={wrappedPath(viewer.handle, year)}
                    className={buttonClass("secondary", "px-3 py-1.5")}
                  >
                    {t("wrapped.yours", { year })}
                  </Link>
                ) : null}
              </div>
            </div>
          ) : null}
          {otherYears ? (
            <nav aria-label={t("wrapped.years")} className="mt-5 flex flex-wrap gap-2">
              {years.map((y) => (
                <Link
                  key={y}
                  href={wrappedPath(profile.handle, y)}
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
              <StatTile
                label={t("wrapped.games")}
                value={wrapped.games}
                hint={before((year) => year.games)}
              />
              <StatTile
                label={t("wrapped.finished")}
                value={wrapped.finished}
                hint={before((year) => year.finished)}
              />
              <StatTile
                label={t("wrapped.hours")}
                value={wrapped.minutes > 0 ? hoursOf(wrapped.minutes) : "–"}
                hint={before((year) => hoursOf(year.minutes))}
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

            <YearShelf wrapped={wrapped} />
            {isMe && wrapped.unrated.total > 0 ? <RateNudge count={toRate} /> : null}
          </>
        )}
        {friends.length > 0 ? <FollowedYears year={year} years={friends} /> : null}
        {nextGoal ? <GoalInvite year={nextGoal} href={goalPath(profile.handle, nextGoal)} /> : null}
        {viewer ? null : <StartYours text={t("wrapped.startYours")} />}
      </article>
    </PageTransition>
  );
}

/** Every game of the year: in rows by rating, or on a wall when few have one. */
function YearShelf({ wrapped }: { wrapped: YearInReview }) {
  const { tiers, unrated } = wrapped;
  const rated = tiers.reduce((sum, tier) => sum + tier.total, 0);
  return (
    <section>
      <h2 className="mb-3 font-display text-xl font-bold">{t("wrapped.wall")}</h2>
      {rated >= ROWS_FROM || rated + unrated.total > WALL ? (
        <RatingRows
          tiers={tiers}
          rest={{ label: t(rated > 0 ? "wrapped.alsoPlayed" : "wrapped.played"), ...unrated }}
          heading="h3"
        />
      ) : (
        <ul className="appear grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
          {yearGames(wrapped).map((game) => (
            <li key={game.id}>
              <GameCard game={game} size="fill" showStore={false} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Changes with what the picture shows, so that a copy from before is never used. */
const storyVersion = (wrapped: YearInReview) =>
  [
    wrapped.games,
    wrapped.finished,
    Math.round(wrapped.minutes / 60),
    ...yearGames(wrapped)
      .slice(0, 11)
      .map((game) => game.id.slice(0, 4)),
  ].join("-");

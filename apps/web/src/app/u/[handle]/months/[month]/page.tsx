import {
  formatAverage,
  formatBlocks,
  getMonthInReview,
  isPlayMonth,
  listPlayedMonths,
  type MonthInReview,
  monthBefore,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RateNudge } from "@/components/game/rate-nudge";
import { RatingBlocks } from "@/components/game/rating-blocks";
import { MonthCalendar } from "@/components/profile/month-calendar";
import { PlayedShelf } from "@/components/profile/played-shelf";
import { ProfileBar } from "@/components/profile/profile-bar";
import { StartYours } from "@/components/profile/start-yours";
import { StatTile } from "@/components/profile/stat-charts";
import { StoryButton } from "@/components/profile/story-button";
import { WrappedHighlight } from "@/components/profile/wrapped-highlight";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { ShareButton } from "@/components/ui/share-button";
import { PageTransition, TAB_TRANSITION } from "@/components/ui/transitions";
import { formatMonth } from "@/lib/format";
import { t } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { monthName, monthStoryVersion, playedMonthPath } from "@/lib/months";
import { getViewer } from "@/lib/session";
import { openGraphBase } from "@/lib/site";
import { countViewerToRate } from "@/lib/to-rate";
import { hoursOf, wrappedPath, yearNumbers } from "@/lib/wrapped";
import { loadProfile } from "../../load";

type Props = { params: Promise<{ handle: string; month: string }> };

async function load(params: Props["params"]) {
  const { handle, month } = await params;
  const profile = isPlayMonth(month) ? await loadProfile(handle) : null;
  return profile ? { profile, month } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await load(params);
  if (!found) return MISSING;
  const { profile, month } = found;
  const what = { name: profile.name, month: formatMonth(month) };
  const path = playedMonthPath(profile.handle, month);
  return {
    title: t("month.title", what),
    description: t("month.description", what),
    alternates: { canonical: path },
    openGraph: {
      ...openGraphBase,
      title: t("month.shareText", what),
      description: t("month.description", what),
      url: path,
    },
  };
}

/** A player's month in games: a calendar of what they played, made to be shared. Public like the profile. */
export default async function MonthPage({ params }: Props) {
  const found = await load(params);
  if (!found) notFound();
  const { profile, month } = found;
  const db = getDb();
  const viewer = await getViewer();
  const isMe = viewer?.id === profile.id;
  const [review, months, toRate] = await Promise.all([
    getMonthInReview(db, profile.id, month),
    listPlayedMonths(db, profile.id),
    isMe ? countViewerToRate(viewer.id) : 0,
  ]);
  const what = { name: profile.name, month: formatMonth(month) };
  const path = playedMonthPath(profile.handle, month);
  const year = Number(month.slice(0, 4));
  // The same game twice says less than one highlight.
  const mostPlayed =
    review.mostPlayed && review.mostPlayed.id !== review.favourite?.id ? review.mostPlayed : null;
  const before = (numberOf: (numbers: NonNullable<MonthInReview["before"]>) => number) => {
    const value = review.before ? numberOf(review.before) : 0;
    return value > 0
      ? t("month.before", { value, month: monthName(monthBefore(month)) })
      : undefined;
  };

  return (
    <PageTransition>
      <article className="space-y-6 sm:space-y-8">
        <ProfileBar profile={profile} />
        <header className="notch relative overflow-hidden border border-line bg-surface px-6 py-8 sm:px-10">
          <p className="font-mono text-xs tracking-widest text-signal-text uppercase">
            {t(
              month === new Date().toISOString().slice(0, 7) ? "month.kickerSoFar" : "month.kicker",
            )}
          </p>
          <h1>
            <span
              aria-hidden="true"
              className="mt-2 block font-display text-5xl leading-none font-bold tracking-tight text-signal-text sm:text-7xl"
            >
              {monthName(month)}
            </span>
            <span className="mt-3 block text-xl font-bold">{t("month.title", what)}</span>
          </h1>
          {review.saves > 0 ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-3">
              <p className="text-ink-muted">{yearNumbers(review)}</p>
              <div className="flex flex-wrap gap-3">
                <ShareButton path={path} text={t("month.shareText", what)} />
                {isMe ? (
                  <StoryButton
                    src={`${path}/story?v=${monthStoryVersion(review)}`}
                    fileName={`memcard-${month}.png`}
                    title={t("month.storyHeading", { month: monthName(month) })}
                    alt={t("month.title", what)}
                  />
                ) : viewer ? (
                  <Link
                    href={playedMonthPath(viewer.handle, month)}
                    className={buttonClass("secondary", "px-3 py-1.5")}
                  >
                    {t("month.yours", { month: monthName(month) })}
                  </Link>
                ) : null}
              </div>
            </div>
          ) : null}
          <Months handle={profile.handle} month={month} months={months} />
        </header>

        {review.saves === 0 ? (
          <EmptyState
            title={t("month.emptyTitle", { month: what.month })}
            body={t("month.emptyBody")}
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
                value={review.games}
                hint={before((numbers) => numbers.games)}
              />
              <StatTile
                label={t("wrapped.finished")}
                value={review.finished}
                hint={before((numbers) => numbers.finished)}
              />
              <StatTile
                label={t("wrapped.hours")}
                value={review.minutes > 0 ? hoursOf(review.minutes) : "–"}
                hint={before((numbers) => hoursOf(numbers.minutes))}
              />
              <StatTile
                label={t("wrapped.average")}
                value={formatAverage(review.ratingAvg) ?? "–"}
                hint={review.ratingAvg !== null ? t("wrapped.averageHint") : undefined}
              />
            </dl>

            <div className="grid gap-6 lg:grid-cols-[minmax(0,36rem)_minmax(0,1fr)] lg:gap-8">
              {review.days.length > 0 ? <MonthCalendar month={month} days={review.days} /> : null}
              {review.favourite || mostPlayed ? (
                <div className="appear grid content-start gap-4 sm:grid-cols-2 lg:grid-cols-1">
                  {review.favourite ? (
                    <WrappedHighlight
                      label={t("month.favourite")}
                      game={review.favourite}
                      hint={t("wrapped.favouriteHint", {
                        blocks: formatBlocks(review.favourite.rating),
                      })}
                    >
                      <RatingBlocks rating={review.favourite.rating} size="sm" />
                    </WrappedHighlight>
                  ) : null}
                  {mostPlayed ? (
                    <WrappedHighlight
                      label={t("wrapped.mostPlayed")}
                      game={mostPlayed}
                      hint={t("wrapped.mostPlayedHint", { hours: hoursOf(mostPlayed.minutes) })}
                    />
                  ) : null}
                </div>
              ) : null}
            </div>

            <PlayedShelf title={t("month.wall")} games={review} />
            {isMe && review.unrated.total > 0 ? <RateNudge count={toRate} /> : null}
          </>
        )}
        {months.some((one) => one.startsWith(`${year}-`)) ? (
          <p>
            <Link
              href={wrappedPath(profile.handle, year)}
              className="font-semibold text-signal-text hover:underline"
            >
              {t("wrapped.title", { name: profile.name, year })}
            </Link>
          </p>
        ) : null}
        {viewer ? null : <StartYours text={t("month.startYours")} />}
      </article>
    </PageTransition>
  );
}

/** The months with something in them just before and after this one. */
function Months({ handle, month, months }: { handle: string; month: string; months: string[] }) {
  // The newest first.
  const around = [
    { month: months.find((one) => one < month), rel: "prev", arrow: "←" },
    { month: months.findLast((one) => one > month), rel: "next", arrow: "→" },
  ];
  if (!around.some((one) => one.month)) return null;
  return (
    <nav aria-label={t("month.months")} className="mt-5 flex flex-wrap gap-2">
      {around.map(({ month: other, rel, arrow }) =>
        other ? (
          <Link
            key={rel}
            href={playedMonthPath(handle, other)}
            rel={rel}
            scroll={false}
            transitionTypes={TAB_TRANSITION}
            className={buttonClass("secondary", "px-3 py-1 font-mono text-xs")}
          >
            {rel === "prev" ? <span aria-hidden="true">{arrow}</span> : null}
            {other.slice(0, 4) === month.slice(0, 4) ? monthName(other) : formatMonth(other)}
            {rel === "next" ? <span aria-hidden="true">{arrow}</span> : null}
          </Link>
        ) : null,
      )}
    </nav>
  );
}

import {
  doneFirstSteps,
  finishedOnThisDay,
  friendsPlaying,
  type GameSummary,
  gameStandingStill,
  getDailyRecord,
  getFirstSteps,
  getMonthSummary,
  getPlayWeek,
  getReviewLikes,
  getYearSummary,
  groupFeed,
  listAwaitedReleases,
  listCommunityThreads,
  listFeed,
  listFrontPageReviews,
  listGamesToLog,
  listRecentShelves,
  listStatusesSince,
  listYearGoals,
  monthToLookBackOn,
  utcDay,
  WRAPPED_FROM,
  worthLookingBack,
  wrappedSeason,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ChecklistTeaser } from "@/components/checklists/teaser";
import { ThreadCard } from "@/components/community/thread-card";
import { DailyBanner } from "@/components/daily/daily-banner";
import { AwaitedGames } from "@/components/game/awaited-games";
import { EAGER_IN_ROW, GameCard, MiniCard } from "@/components/game/game-card";
import { GameRow } from "@/components/game/game-row";
import { GameToCome } from "@/components/game/game-to-come";
import { PickedForYou } from "@/components/game/picked-for-you";
import { GoalInvite } from "@/components/goals/goal-invite";
import { GoalStrip } from "@/components/goals/goal-strip";
import { FirstSteps } from "@/components/home/first-steps";
import { MemoryStrip } from "@/components/home/memory-strip";
import { MonthStrip } from "@/components/home/month-strip";
import { StillPlaying } from "@/components/home/still-playing";
import { WrappedStrip } from "@/components/home/wrapped-strip";
import { ListCard } from "@/components/list/list-card";
import { FriendsPlaying } from "@/components/people/friends-playing";
import { PlayIcon, StartTimer } from "@/components/playing/start-timer";
import { PlayWeekCard } from "@/components/profile/play-week";
import { ActivityGroup } from "@/components/save/activity-card";
import { ReviewCard } from "@/components/save/review-card";
import { ReviewLike } from "@/components/save/review-like";
import { CardScroller } from "@/components/ui/card-scroller";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass, SectionTitle } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { cachedHomeRows } from "@/lib/catalogue-cache";
import { communityAvailable } from "@/lib/community-availability";
import { dailyAvailable } from "@/lib/daily-availability";
import { goalPath, goalYearToSet, inGoalSeason } from "@/lib/goals";
import { HOME_STRIPS, type HomeStrip } from "@/lib/home-strips";
import { t } from "@/lib/i18n";
import { timerAvailable, viewerTimer } from "@/lib/play-timer";
import { refreshAccountsAfter } from "@/lib/refresh-accounts";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { pickedForHome } from "@/lib/suggestions";

export const metadata: Metadata = {
  title: { absolute: t("home.metaTitle") },
  description: t("home.metaDescription"),
  alternates: { canonical: "/" },
};

/** Entries from friends: more on wide screens, where they stand next to the player's own games. */
const NEWS = 4;
const NEWS_WIDE = 6;

/** A list whose cards stand in a row that scrolls sideways on phones, and in a grid on the rest. */
const SWIPED =
  "max-sm:-mx-4 max-sm:snap-x max-sm:snap-mandatory max-sm:scroll-px-4 max-sm:px-4 max-sm:[scrollbar-width:none] sm:grid sm:grid-cols-2 sm:overflow-visible sm:pb-0";
const SWIPED_CARD = "max-sm:w-[82%] max-sm:shrink-0 max-sm:snap-start";

/** A titled, scrollable row of cards. `first` is the one near the top of the page. */
function CardRow({
  title,
  games,
  href,
  first = false,
}: {
  title: string;
  games: GameSummary[];
  href?: string;
  first?: boolean;
}) {
  if (games.length === 0) return null;
  return (
    <GameRow title={title} href={href}>
      {games.map((game, i) => (
        <li key={game.id} className="snap-start">
          <GameCard game={game} eager={first && i < EAGER_IN_ROW} />
        </li>
      ))}
    </GameRow>
  );
}

function Hero({ covers }: { covers: GameSummary[] }) {
  return (
    <section className="notch relative overflow-hidden border border-line bg-surface/90 px-6 py-10 sm:px-10 sm:py-14">
      <div className="relative z-10 max-w-md">
        <p className="font-mono text-xs tracking-widest text-signal-text uppercase">
          {t("brand.tagline")}
        </p>
        <h1 className="mt-3 text-4xl font-bold sm:text-5xl">{t("home.heroTitle")}</h1>
        <p className="mt-4 text-lg text-ink-muted">{t("home.heroBody")}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/sign-up" className={buttonClass("primary")}>
            {t("home.heroCta")}
          </Link>
          <Link href="/games" className={buttonClass("secondary")}>
            {t("home.heroBrowse")}
          </Link>
          {dailyAvailable() ? (
            <Link href="/daily" className={buttonClass("secondary")}>
              {t("home.dailyCta")}
            </Link>
          ) : null}
        </div>
      </div>
      {/* A fanned-out stack of cards, like a memory card's save slots. Decorative. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 -right-10 hidden -translate-y-1/2 md:block"
      >
        <div className="relative h-72 w-[26rem]">
          {covers.slice(0, 5).map((game, i) => (
            <div
              key={game.id}
              className="absolute top-0"
              style={{
                left: `${i * 4.6}rem`,
                transform: `rotate(${(i - 2) * 5}deg) translateY(${Math.abs(i - 2) * 10}px)`,
                zIndex: 5 - Math.abs(i - 2),
              }}
            >
              <div>
                <GameCard game={game} link={false} showStore={false} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Why sign up, for visitors who scrolled past everything else. */
function Pitch() {
  return (
    <section
      aria-labelledby="pitch-title"
      className="notch border border-line bg-surface px-6 py-8 sm:px-10"
    >
      <h2 id="pitch-title" className="text-2xl font-bold sm:text-3xl">
        {t("home.pitchTitle")}
      </h2>
      <ul className="mt-4 grid gap-3 text-ink-muted sm:grid-cols-3">
        {(["pitchLog", "pitchRate", "pitchShelves"] as const).map((key) => (
          <li key={key} className="border-l-2 border-signal pl-3">
            {t(`home.${key}`)}
          </li>
        ))}
      </ul>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/sign-up" className={buttonClass("primary")}>
          {t("home.pitchCta")}
        </Link>
        <Link href="/sign-in" className={buttonClass("secondary")}>
          {t("home.pitchSignIn")}
        </Link>
      </div>
    </section>
  );
}

type FrontPageReview = Awaited<ReturnType<typeof listFrontPageReviews>>[number];

function Reviews({
  reviews,
  likes,
  viewer,
}: {
  reviews: FrontPageReview[];
  likes: Awaited<ReturnType<typeof getReviewLikes>> | null;
  viewer: Awaited<ReturnType<typeof getViewer>>;
}) {
  if (reviews.length === 0) return null;
  return (
    <section>
      <SectionTitle>{t("home.newReviews")}</SectionTitle>
      <CardScroller className={SWIPED}>
        {reviews.map((r) => (
          <li key={r.saveId} className={SWIPED_CARD}>
            <ReviewCard
              review={r}
              showGame
              like={
                likes ? (
                  <ReviewLike
                    saveId={r.saveId}
                    author={r.author}
                    likes={likes.get(r.saveId)}
                    viewer={viewer}
                  />
                ) : null
              }
            />
          </li>
        ))}
      </CardScroller>
    </section>
  );
}

export default async function HomePage() {
  const db = getDb();
  const viewer = await getViewer();
  if (viewer) refreshAccountsAfter(viewer.id);
  const safety = socialAvailable();
  const today = utcDay();
  const closed = async (strip: HomeStrip, value: string | number) =>
    (await cookies()).get(HOME_STRIPS[strip].cookie)?.value === String(value);
  const lookBack = viewer ? wrappedSeason(today) : null;
  const lastMonth = viewer ? monthToLookBackOn(today) : null;
  const [
    { popular, fresh, coming, topRated },
    wishes,
    reviews,
    shelves,
    playing,
    feed,
    discussions,
    friends,
    awaited,
    week,
    picked,
    goals,
    wrapped,
    month,
    steps,
    standing,
    memory,
    timer,
  ] = await Promise.all([
    cachedHomeRows(),
    viewer ? listStatusesSince(db, viewer.id, today) : Promise.resolve(null),
    listFrontPageReviews(db, 6, { viewerId: viewer?.id, safety }),
    // A signed-in player sees fewer, and only other players'.
    safety ? listRecentShelves(db, viewer ? 3 : 6, viewer?.id) : Promise.resolve([]),
    viewer ? listGamesToLog(db, viewer.id, 8) : Promise.resolve([]),
    // Many more than are shown: what a friend logged on one day is one entry.
    viewer ? listFeed(db, viewer.id, { limit: 60, safety }) : Promise.resolve([]),
    communityAvailable()
      ? listCommunityThreads(db, { limit: 3, viewerId: viewer?.id })
      : Promise.resolve(null),
    viewer ? friendsPlaying(db, viewer.id, { limit: 12, safety }) : Promise.resolve([]),
    viewer ? listAwaitedReleases(db, viewer.id, today) : Promise.resolve([]),
    viewer ? getPlayWeek(db, viewer.id) : Promise.resolve(null),
    viewer ? pickedForHome(viewer.id) : Promise.resolve([]),
    viewer && safety ? listYearGoals(db, viewer.id) : Promise.resolve([]),
    viewer && lookBack && !(await closed("wrapped", lookBack))
      ? getYearSummary(db, viewer.id, lookBack)
      : Promise.resolve(null),
    viewer && lastMonth && !(await closed("month", lastMonth))
      ? getMonthSummary(db, viewer.id, lastMonth)
      : Promise.resolve(null),
    viewer && !(await closed("steps", viewer.id.slice(0, 8)))
      ? getFirstSteps(db, viewer.id)
      : Promise.resolve(null),
    viewer && !(await closed("still", today.slice(0, 7)))
      ? gameStandingStill(db, viewer.id, today)
      : Promise.resolve(null),
    viewer && !(await closed("memory", today))
      ? finishedOnThisDay(db, viewer.id, today)
      : Promise.resolve(null),
    viewerTimer(),
  ]);
  const canStart = timerAvailable() && !timer;
  // What a new player has left to do, instead of rows with nothing in them.
  const starting = steps && !doneFirstSteps(steps) ? steps : null;
  const nothingYet =
    starting && !starting.queue && !week?.sessions && playing.length === 0 && feed.length === 0;
  const goal = goals.find(({ year }) => year === Number(today.slice(0, 4)));
  // Around New Year, the year that ends, for whoever has something to look back on.
  // In the first days of December the month that ended goes first: the year isn't over.
  const showMonth = month !== null && worthLookingBack(month);
  const showWrapped = !showMonth && wrapped !== null && wrapped.games >= WRAPPED_FROM;
  // Then, an invitation to set the goal for the year ahead, until they do or close it. Wrapped ends
  // with it too.
  const goalYear = goalYearToSet(today);
  const inviteToGoal =
    viewer &&
    safety &&
    !showWrapped &&
    !starting &&
    inGoalSeason(today) &&
    !goals.some(({ year }) => year === goalYear) &&
    !(await closed("goal", goalYear));
  // Today's puzzle, until it's played or closed for the day.
  const daily =
    viewer && dailyAvailable() && !(await closed("daily", today))
      ? await getDailyRecord(db, viewer.id, today)
      : null;
  const showDaily = daily && !daily.finished;
  const likes = safety
    ? await getReviewLikes(
        db,
        reviews.map((r) => r.saveId),
        viewer?.id,
      )
    : null;

  return (
    <PageTransition>
      <div className="space-y-9 sm:space-y-12">
        {viewer ? <h1 className="sr-only">{t("home.heading")}</h1> : null}
        {starting || showMonth || showWrapped || memory || showDaily || goal || inviteToGoal ? (
          <div className="space-y-3">
            {viewer && starting ? (
              <FirstSteps steps={starting} closeAs={viewer.id.slice(0, 8)} />
            ) : null}
            {viewer && showMonth ? <MonthStrip review={month} handle={viewer.handle} /> : null}
            {viewer && showWrapped ? (
              <WrappedStrip wrapped={wrapped} handle={viewer.handle} />
            ) : null}
            {memory ? <MemoryStrip memory={memory} today={today} /> : null}
            {showDaily ? <DailyBanner day={today} streak={daily.streak} /> : null}
            {viewer && goal ? <GoalStrip goal={goal} handle={viewer.handle} /> : null}
            {viewer && inviteToGoal ? (
              <GoalInvite year={goalYear} href={goalPath(viewer.handle, goalYear)} closable />
            ) : null}
          </div>
        ) : null}
        {nothingYet ? null : viewer ? (
          // Side by side on wide screens: what you're playing, and what friends are.
          <div className="grid gap-9 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-10">
            <div className="space-y-9">
              <section>
                <SectionTitle
                  action={
                    <Link
                      href="/next"
                      className="inline-flex min-h-6 items-center text-sm text-ink-muted hover:text-ink"
                    >
                      {t("picker.link")} →
                    </Link>
                  }
                >
                  {t("home.nowPlaying")}
                </SectionTitle>
                {playing.length === 0 ? (
                  <EmptyState
                    title={t("home.nowPlayingEmptyTitle")}
                    body={t("home.nowPlayingEmpty")}
                    action={
                      <div className="flex flex-wrap justify-center gap-3">
                        <Link href="/log" className={buttonClass("primary")}>
                          {t("log.cta")}
                        </Link>
                        <Link href="/games" className={buttonClass("secondary")}>
                          {t("home.heroBrowse")}
                        </Link>
                      </div>
                    }
                  />
                ) : (
                  <CardScroller>
                    {playing.map((g) => (
                      <li key={g.id} className="w-32 shrink-0 sm:w-36">
                        <GameCard game={g} />
                        <div className="mt-2 flex gap-1.5">
                          {canStart && !g.tracked ? (
                            <StartTimer
                              gameId={g.id}
                              label={t("playing.startGame", { title: g.title })}
                              className="grid size-9 shrink-0 place-items-center border border-line bg-surface transition hover:border-signal hover:text-signal-text"
                            >
                              <PlayIcon />
                            </StartTimer>
                          ) : null}
                          <Link
                            href={`/log?game=${g.id}`}
                            className="flex min-h-9 grow items-center justify-center gap-1 border border-line bg-surface text-sm font-semibold transition hover:border-signal hover:text-signal-text"
                          >
                            + {t("home.session")}
                          </Link>
                        </div>
                      </li>
                    ))}
                  </CardScroller>
                )}
                {/* Not on top of a new player's first steps. */}
                {starting ? null : (
                  <StillPlaying
                    month={today.slice(0, 7)}
                    game={
                      standing && {
                        id: standing.id,
                        title: standing.title,
                        lastPlayedOn: standing.lastPlayedOn,
                        cover: <MiniCard game={standing} className="w-10" />,
                      }
                    }
                  />
                )}
              </section>
              {week ? <PlayWeekCard week={week} handle={viewer.handle} /> : null}
            </div>

            <section>
              <SectionTitle
                action={
                  <Link
                    href={feed.length > 0 ? "/feed" : "/people"}
                    className="text-sm font-semibold text-signal-text hover:underline"
                  >
                    {feed.length > 0 ? `${t("feed.all")} →` : t("feed.findPeople")}
                  </Link>
                }
              >
                {t("feed.title")}
              </SectionTitle>
              {feed.length === 0 ? (
                <p className="text-ink-muted">{t("feed.empty")}</p>
              ) : (
                <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-1">
                  {groupFeed(feed)
                    .slice(0, NEWS_WIDE)
                    .map((items, i) => (
                      <li key={items[0]?.saveId} className={i < NEWS ? "" : "max-lg:hidden"}>
                        <ActivityGroup items={items} viewerId={viewer.id} covers={5} />
                      </li>
                    ))}
                </ul>
              )}
            </section>
          </div>
        ) : (
          <Hero covers={popular.games} />
        )}

        {friends.length > 0 ? (
          <section>
            <SectionTitle
              action={
                <Link
                  href="/together"
                  className="text-sm font-semibold text-signal-text hover:underline"
                >
                  {t("together.link")} →
                </Link>
              }
            >
              {t("people.playingTitle")}
            </SectionTitle>
            <FriendsPlaying rows={friends} />
          </section>
        ) : null}

        <AwaitedGames games={awaited} today={today} />
        <PickedForYou picked={picked} />

        <CardRow
          title={popular.thisWeek ? t("home.popularWeek") : t("home.popular")}
          games={popular.games}
          href="/games"
          first={!viewer}
        />
        {viewer ? null : <ChecklistTeaser />}
        {viewer ? null : <Reviews reviews={reviews} likes={likes} viewer={viewer} />}
        {shelves.length > 0 ? (
          <section>
            <SectionTitle
              action={
                <Link
                  href="/shelves"
                  className="text-sm font-semibold text-signal-text hover:underline"
                >
                  {t("home.seeAll")} →
                </Link>
              }
            >
              {t("home.shelves")}
            </SectionTitle>
            <CardScroller className={`${SWIPED} lg:grid-cols-3`}>
              {shelves.map((shelf) => (
                <li key={shelf.id} className={SWIPED_CARD}>
                  <ListCard
                    list={shelf}
                    owner={shelf.owner}
                    href={`/u/${encodeURIComponent(shelf.owner.handle)}/shelves/${shelf.id}`}
                  />
                </li>
              ))}
            </CardScroller>
          </section>
        ) : null}
        {discussions ? (
          <section className="community-home-section">
            <SectionTitle
              action={
                <Link
                  href="/community"
                  className="text-sm font-semibold text-signal-text hover:underline"
                >
                  {t("home.seeAll")} →
                </Link>
              }
            >
              {t("community.title")}
            </SectionTitle>
            {discussions.threads.length ? (
              <div className="community-thread-list">
                {discussions.threads.map((thread) => (
                  <ThreadCard key={thread.id} thread={thread} />
                ))}
              </div>
            ) : (
              <div className="community-home-prompt">
                <span aria-hidden="true">✎</span>
                <p>{t("community.emptyBody")}</p>
                <Link href="/community">{t("community.newThread")} →</Link>
              </div>
            )}
          </section>
        ) : null}
        <CardRow title={t("home.newReleases")} games={fresh} href="/games?sort=newest" />
        {coming.length > 0 ? (
          <GameRow title={t("calendar.awaited")} href="/releases">
            {coming.map((game) => (
              <li key={game.id} className="w-32 shrink-0 snap-start sm:w-36">
                <GameToCome game={game} wishes={wishes} size="md" />
              </li>
            ))}
          </GameRow>
        ) : null}
        {/* Whoever has games picked for them has better ideas above. */}
        {picked.length > 0 ? null : (
          <CardRow title={t("home.topRated")} games={topRated} href="/games?sort=rating" />
        )}

        {viewer ? <Reviews reviews={reviews} likes={likes} viewer={viewer} /> : <Pitch />}
      </div>
    </PageTransition>
  );
}

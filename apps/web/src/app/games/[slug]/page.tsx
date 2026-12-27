import {
  formatAverage,
  friendsOnGame,
  type GameSummary,
  genreStyle,
  getCommentCounts,
  getGameBySlug,
  getListsForGame,
  getReviewLikes,
  getSale,
  getStatus,
  listCommunityThreads,
  listGameReviews,
  listListsWithGame,
  listPlayedAmong,
  listRecommenders,
  listRestOfSeries,
  listSeriesOf,
  listUserSavesForGame,
  type SeriesBrief,
  storeLinksFor,
} from "@memcard/core";
import { onlyYear } from "@memcard/core/release-dates";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { ThreadCard } from "@/components/community/thread-card";
import { CoverImage } from "@/components/game/cover-image";
import { GameCard, GameCover } from "@/components/game/game-card";
import { GameLabels } from "@/components/game/game-labels";
import { GameRow } from "@/components/game/game-row";
import { GroupLinks } from "@/components/game/group-links";
import { RatingBlocks, RatingHistogram } from "@/components/game/rating-blocks";
import { SeriesRow } from "@/components/game/series-row";
import { StatusPicker } from "@/components/game/status-picker";
import { StoreLinks } from "@/components/game/store-links";
import { WikipediaIntro } from "@/components/game/wikipedia-intro";
import { AddToList } from "@/components/list/add-to-list";
import { gameCount } from "@/components/list/list-card";
import { FriendsOnGame } from "@/components/people/friends-on-game";
import { RecommendButton } from "@/components/people/recommend-button";
import { RecommendedBy } from "@/components/people/recommended-by";
import { PlayIcon, StartTimer } from "@/components/playing/start-timer";
import { SaleLine } from "@/components/sales/sale-price";
import { LogSaveDialog } from "@/components/save/log-save-dialog";
import { ReviewCard } from "@/components/save/review-card";
import { ReviewLike } from "@/components/save/review-like";
import { JsonLd } from "@/components/seo/json-ld";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass, Mono, SectionTitle } from "@/components/ui/primitives";
import { ShareButton } from "@/components/ui/share-button";
import { SignInLink } from "@/components/ui/sign-in-link";
import { PageTransition } from "@/components/ui/transitions";
import { monthPath } from "@/lib/calendar";
import { isWellKnown, similarGames } from "@/lib/catalogue-cache";
import { communityAvailable } from "@/lib/community-availability";
import { isOwnLabel } from "@/lib/cover-image";
import { formatDate, formatRelease, formatYear, todayIso } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { canStartTimer } from "@/lib/play-timer";
import { getViewer, reviewLock } from "@/lib/session";
import { absoluteUrl, openGraphBase } from "@/lib/site";
import { socialAvailable } from "@/lib/social-availability";
import { truncate } from "@/lib/text";
import { logSaveAction, setStatusAction } from "./actions";

type Props = { params: Promise<{ slug: string }> };

/** How many shelves with the game its page names. */
const SHELVES_SHOWN = 4;

const loadGame = cache((slug: string) => getGameBySlug(getDb(), slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const game = await loadGame((await params).slug);
  if (!game) return MISSING;
  const year = formatYear(game.firstReleasedOn);
  const description = game.summary
    ? truncate(game.summary, 200)
    : t("share.gameDescription", { title: year ? `${game.title} (${year})` : game.title });
  return {
    title: year ? `${game.title} (${year})` : game.title,
    description,
    // The light versions for programs (.md, .json) are described in /llms.txt and not linked here:
    // every crawler that found the links fetched the same game three times.
    alternates: { canonical: `/games/${game.slug}` },
    openGraph: { ...openGraphBase, title: game.title, description, url: `/games/${game.slug}` },
  };
}

/** The page is fine without these games, and visitors' copies of it are kept for a day. */
const orNone = (games: Promise<GameSummary[]>) =>
  games.catch((error): GameSummary[] => {
    console.error("Finding more games for a game's page failed:", error);
    return [];
  });

/** The rest of its closest series, then games like it that aren't in that row. */
async function MoreGames({
  game,
  series,
  editions,
  viewerId,
}: {
  game: { id: string; slug: string; title: string };
  series: SeriesBrief | undefined;
  /** Its own editions, already on the page. */
  editions: { id: string }[];
  viewerId: string | undefined;
}) {
  const db = getDb();
  const found = series ? await orNone(listRestOfSeries(db, series.id, game.id)) : [];
  const rest = found.filter(({ id }) => !editions.some((edition) => edition.id === id));
  const ids = rest.map((game) => game.id);
  const played = viewerId ? await listPlayedAmong(db, viewerId, ids) : undefined;
  return (
    <>
      {series ? (
        <SeriesRow series={series} games={rest} played={played} today={todayIso()} />
      ) : null}
      {/* Finding these takes longer. */}
      <Suspense>
        <SimilarGames game={game} without={ids} />
      </Suspense>
    </>
  );
}

async function SimilarGames({
  game,
  without,
}: {
  game: { id: string; slug: string; title: string };
  without: string[];
}) {
  const similar = await orNone(similarGames(game.id, without));
  const all = (await isWellKnown(game.id).catch(() => false))
    ? `/games-like/${game.slug}`
    : undefined;
  return similar.length > 0 ? (
    <GameRow title={t("game.similar", { title: game.title })} href={all}>
      {similar.map((g) => (
        <li key={g.id} className="snap-start">
          <GameCard game={g} />
        </li>
      ))}
    </GameRow>
  ) : null;
}

/** A fact about the game: a line on phones, its name over it in the narrow column of wide screens. */
const FACT = "grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 md:block";

/** Some shelves that have the game, and the way to the rest. */
function ShelvesWithGame({
  shelves,
  title,
}: {
  shelves: Awaited<ReturnType<typeof listListsWithGame>>;
  title: string;
}) {
  return (
    <>
      <ul className="space-y-2 text-sm">
        {shelves.slice(0, SHELVES_SHOWN).map((list) => (
          <li key={list.id}>
            <Link
              href={`/u/${encodeURIComponent(list.owner.handle)}/shelves/${list.id}`}
              className="font-semibold break-words hover:text-signal-text hover:underline"
            >
              {list.title}
            </Link>
            <span className="block font-mono text-xs text-ink-muted">
              {`${t("lists.by", { name: list.owner.name })} · ${gameCount(list.count)}`}
            </span>
          </li>
        ))}
      </ul>
      {shelves.length > SHELVES_SHOWN ? (
        <Link
          href={`/shelves?q=${encodeURIComponent(title)}`}
          className="mt-2 inline-flex min-h-6 items-center text-sm font-semibold text-signal-text hover:underline"
        >
          {t("lists.moreWithGame")} →
        </Link>
      ) : null}
    </>
  );
}

export default async function GamePage({ params }: Props) {
  const { slug } = await params;
  const [game, viewer] = await Promise.all([loadGame(slug), getViewer()]);
  if (!game) notFound();

  const db = getDb();
  const social = socialAvailable();
  const { stats } = game;
  const [reviews, mySaves, myStatus, community, reviewLocked, friends, series] = await Promise.all([
    listGameReviews(db, game.id, { limit: 10, viewerId: viewer?.id, safety: social }),
    viewer ? listUserSavesForGame(db, viewer.id, game.id) : Promise.resolve([]),
    viewer ? getStatus(db, viewer.id, game.id) : Promise.resolve(null),
    communityAvailable()
      ? listCommunityThreads(db, { gameId: game.id, limit: 4, viewerId: viewer?.id })
      : Promise.resolve(null),
    viewer ? reviewLock() : Promise.resolve(null),
    viewer ? friendsOnGame(db, viewer.id, game.id, { safety: social }) : Promise.resolve([]),
    listSeriesOf(db, game.id),
  ]);
  // Said until they've played it: from then on it's their own rating that counts.
  const unplayed =
    mySaves.length === 0 && (!myStatus || myStatus === "queued" || myStatus === "wishlist");
  const released = game.firstReleasedOn;
  // Not out yet, as far as its date says.
  const toCome = released !== null && released > todayIso();
  const [likes, commentCounts, myLists, featuring, recommenders, sale, canStart] = social
    ? await Promise.all([
        getReviewLikes(
          db,
          reviews.map((r) => r.saveId),
          viewer?.id,
        ),
        getCommentCounts(db, { saveIds: reviews.map((r) => r.saveId) }),
        viewer ? getListsForGame(db, viewer.id, game.id) : Promise.resolve(null),
        // One more than shown says whether there are others to see.
        listListsWithGame(db, game.id, { viewerId: viewer?.id, limit: SHELVES_SHOWN + 1 }),
        viewer && unplayed ? listRecommenders(db, viewer.id, game.id, 3) : Promise.resolve([]),
        viewer && unplayed ? getSale(db, viewer.id, game.id) : Promise.resolve(null),
        viewer && !toCome ? canStartTimer(game.id) : Promise.resolve(false),
      ])
    : [null, null, null, [], [], null, false];
  const average = formatAverage(stats?.ratingAvg ?? null);
  const stores = storeLinksFor(game);
  const structured = {
    "@context": "https://schema.org",
    "@type": "VideoGame",
    name: game.title,
    url: absoluteUrl(`/games/${game.slug}`),
    ...(game.coverUrl ? { image: absoluteUrl(game.coverUrl) } : {}),
    ...(game.summary ? { description: truncate(game.summary, 500) } : {}),
    ...(released ? { datePublished: onlyYear(released) ? formatYear(released) : released } : {}),
    genre: game.genres.map((g) => g.name),
    gamePlatform: game.platforms.map((p) => p.name),
    ...(stats?.ratingCount && stats.ratingAvg
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            // Stored as half-blocks (1–10); shown to search engines on the five-block scale.
            ratingValue: Number((stats.ratingAvg / 2).toFixed(1)),
            bestRating: 5,
            worstRating: 0.5,
            ratingCount: stats.ratingCount,
          },
        }
      : {}),
  };

  return (
    <PageTransition>
      <JsonLd data={structured} />
      <article className="space-y-10">
        {/* Hero: the cover over a soft, blurred wash of its own colours. */}
        <section className="relative -mt-8 pt-8 pb-6">
          {game.coverUrl ? (
            <div
              aria-hidden="true"
              // Full-bleed and fading out downwards, so the wash has no hard edges.
              className="pointer-events-none absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 overflow-hidden [mask-image:linear-gradient(to_bottom,black_55%,transparent)]"
            >
              {/* A tiny version is enough: it is blurred heavily anyway. */}
              <CoverImage
                src={game.coverUrl}
                alt=""
                sizes="64px"
                className="absolute inset-0 h-full w-full scale-125 object-cover opacity-35 blur-3xl saturate-150"
              />
              <div className="absolute inset-0 bg-paper/55" />
            </div>
          ) : null}

          <div className="grid gap-8 md:grid-cols-[13rem_1fr]">
            <div className="mx-auto w-40 sm:w-48 md:w-full">
              <GameCover game={game} />
              {isOwnLabel(game.coverUrl) ? (
                <p className="mt-2 text-center text-xs text-ink-muted">{t("game.ownLabel")}</p>
              ) : null}
            </div>

            <div className="min-w-0 space-y-5">
              <header>
                <h1 className="font-game text-4xl font-semibold tracking-tight sm:text-5xl">
                  {game.title}
                </h1>
                {game.goty ? (
                  <Link
                    href="/games?tag=goty"
                    className="holo relative mt-3 inline-block rounded-full px-3 py-1 text-sm font-semibold text-[#1b1a17]"
                  >
                    {t("labels.gotyBadge")}
                  </Link>
                ) : null}
                <p className="mt-2 text-ink-muted">
                  {!toCome
                    ? formatYear(released)
                    : onlyYear(released)
                      ? t("game.comesOutIn", { year: formatYear(released) })
                      : t("game.comesOut", { date: formatDate(released) })}
                  {game.developers.length > 0 ? " · " : null}
                  <GroupLinks base="/studios" groups={game.developers} />
                </p>
              </header>

              <div className="flex flex-wrap items-end gap-6">
                <div>
                  <div className="font-display text-4xl font-bold">{average ?? "–"}</div>
                  <Mono className="block">
                    {stats?.ratingCount
                      ? tn("game.ratings", stats.ratingCount)
                      : t("game.noRatings")}
                  </Mono>
                  <Mono className="block">{tn("game.saves", stats?.saveCount ?? 0)}</Mono>
                </div>
                {stats?.ratingCount ? <RatingHistogram histogram={stats.histogram} /> : null}
                <div className="flex flex-wrap items-center gap-3 sm:ml-auto">
                  {viewer && social ? (
                    <RecommendButton game={{ id: game.id, title: game.title }} />
                  ) : null}
                  <ShareButton
                    path={`/games/${game.slug}`}
                    text={t("share.gameText", { title: game.title })}
                  />
                </div>
              </div>

              {recommenders.length > 0 ? <RecommendedBy people={recommenders} /> : null}

              {viewer ? (
                <div className="grid gap-4 border border-line bg-surface/80 p-4 backdrop-blur-sm sm:grid-cols-[12rem_1fr] sm:items-end">
                  <LogSaveDialog
                    gameId={game.id}
                    gameTitle={game.title}
                    platforms={game.platforms}
                    action={logSaveAction.bind(null, game.id, game.slug)}
                    playedWith={social ? { gameId: game.id } : undefined}
                    reviewLocked={reviewLocked}
                  />
                  <StatusPicker
                    current={myStatus}
                    change={setStatusAction.bind(null, game.id, game.slug)}
                  />
                  {toCome && social ? (
                    <p className="text-sm text-ink-muted sm:col-span-2">
                      {myStatus === "wishlist" || myStatus === "queued"
                        ? t("game.waiting")
                        : t("game.waitFor")}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-semibold text-signal-text sm:col-span-2">
                    <Link href={`/log?game=${game.id}`} className="hover:underline">
                      + {t("log.cta")}
                    </Link>
                    {canStart ? (
                      <StartTimer
                        gameId={game.id}
                        className="inline-flex min-h-6 items-center gap-1.5 hover:underline"
                      >
                        <PlayIcon className="size-3" /> {t("playing.start")}
                      </StartTimer>
                    ) : null}
                  </div>
                  {myLists ? (
                    <div className="sm:col-span-2">
                      <AddToList
                        lists={myLists}
                        game={game}
                        newListHref={`/u/${encodeURIComponent(viewer.handle)}/shelves?add=${game.id}`}
                      />
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-2">
                  <SignInLink className={buttonClass("primary")}>
                    {t("game.signInToLog")}
                  </SignInLink>
                  {toCome && social ? (
                    <p className="text-sm text-ink-muted">{t("game.waitForVisitor")}</p>
                  ) : null}
                </div>
              )}

              {stores.length > 0 ? (
                <div>
                  <h2 className="mb-2 text-sm font-semibold">{t("store.whereToPlay")}</h2>
                  {sale ? <SaleLine sale={sale} /> : null}
                  <StoreLinks links={stores} />
                </div>
              ) : null}
            </div>
          </div>
        </section>

        {/* On wide screens the facts stand to the right of everything; on phones, after what the
            game is about and what the player and their friends did with it. */}
        <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_16rem] md:grid-rows-[auto_1fr]">
          <div className="min-w-0 space-y-10 empty:hidden">
            {game.summary ? (
              <p className="prose-review">{game.summary}</p>
            ) : (
              <Suspense>
                <WikipediaIntro gameId={game.id} />
              </Suspense>
            )}

            {mySaves.length > 0 ? (
              <section>
                <SectionTitle>{t("game.yourSaves")}</SectionTitle>
                <ul className="divide-y divide-line">
                  {mySaves.map((s) => (
                    <li key={s.id}>
                      <Link
                        href={`/saves/${s.id}`}
                        className="flex items-center gap-4 px-1 py-2 transition hover:bg-surface"
                      >
                        <Mono>{formatDate(s.finishedOn ?? s.startedOn, "short") || "—"}</Mono>
                        <RatingBlocks rating={s.rating} size="sm" />
                        {s.platform ? (
                          <span className="text-sm text-ink-muted">{s.platform}</span>
                        ) : null}
                        {s.isReplay ? <Mono>{t("save.replayBadge")}</Mono> : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <FriendsOnGame friends={friends} />
          </div>

          <aside className="min-w-0 md:col-start-2 md:row-span-2 md:row-start-1">
            <div className="md:sr-only">
              <SectionTitle>{t("game.details")}</SectionTitle>
            </div>
            <dl className="space-y-3 text-sm md:border-l md:border-line md:pl-4">
              {released ? (
                <div className={FACT}>
                  <dt className="font-mono text-xs text-ink-muted">
                    {toCome ? t("game.toCome") : t("game.released")}
                  </dt>
                  <dd>
                    {toCome && !onlyYear(released) ? (
                      // What else comes out then.
                      <Link
                        href={monthPath(released.slice(0, 7))}
                        className="hover:text-signal-text hover:underline"
                      >
                        {formatRelease(released)}
                      </Link>
                    ) : (
                      formatRelease(released)
                    )}
                  </dd>
                </div>
              ) : null}
              {game.platforms.length > 0 ? (
                <div className={FACT}>
                  <dt className="font-mono text-xs text-ink-muted">{t("game.platforms")}</dt>
                  <dd>
                    {game.platforms.map((p, i) => (
                      <span key={p.slug}>
                        {i > 0 ? ", " : ""}
                        <Link
                          href={`/games?platform=${p.slug}`}
                          className="hover:text-signal-text hover:underline"
                        >
                          {p.name}
                        </Link>
                      </span>
                    ))}
                  </dd>
                </div>
              ) : null}
              {game.genres.length > 0 ? (
                <div className={FACT}>
                  <dt className="font-mono text-xs text-ink-muted">{t("game.genres")}</dt>
                  <dd className="mt-1 flex flex-wrap gap-1.5">
                    {game.genres.map((g) => (
                      <Link
                        key={g.slug}
                        href={`/games?genre=${g.slug}`}
                        className="rounded-full border border-line bg-surface px-2 py-0.5 text-xs hover:border-ink-muted"
                      >
                        <span
                          aria-hidden="true"
                          className="mr-1 inline-block size-2 rounded-full align-middle"
                          style={{ background: genreStyle(g.slug).frame }}
                        />
                        {g.name}
                      </Link>
                    ))}
                  </dd>
                </div>
              ) : null}
              {series.length > 0 ? (
                <div className={FACT}>
                  <dt className="font-mono text-xs text-ink-muted">{t("game.series")}</dt>
                  <dd>
                    <GroupLinks base="/series" groups={series} />
                  </dd>
                </div>
              ) : null}
              {game.developers.length > 0 ? (
                <div className={FACT}>
                  <dt className="font-mono text-xs text-ink-muted">{t("game.developer")}</dt>
                  <dd>
                    <GroupLinks base="/studios" groups={game.developers} />
                  </dd>
                </div>
              ) : null}
              {game.publishers.length > 0 ? (
                <div className={FACT}>
                  <dt className="font-mono text-xs text-ink-muted">{t("game.publisher")}</dt>
                  <dd>
                    <GroupLinks base="/studios" groups={game.publishers} />
                  </dd>
                </div>
              ) : null}
            </dl>
            {featuring.length > 0 ? (
              <section className="mt-8 border-l border-line pl-4 max-md:hidden">
                <h2 className="mb-2 font-mono text-xs text-ink-muted">{t("lists.featuring")}</h2>
                <ShelvesWithGame shelves={featuring} title={game.title} />
              </section>
            ) : null}
          </aside>

          <div className="min-w-0 space-y-10 md:col-start-1">
            {game.tags.length > 0 ? (
              <section>
                <SectionTitle>{t("labels.title")}</SectionTitle>
                <GameLabels labels={game.tags} />
              </section>
            ) : null}

            <section>
              <SectionTitle>{t("game.reviews")}</SectionTitle>
              {reviews.length === 0 ? (
                <EmptyState title={t("game.noReviewsTitle")} body={t("game.noReviews")} />
              ) : (
                <ul className="space-y-4">
                  {reviews.map((r, _i) => (
                    <li key={r.saveId}>
                      <ReviewCard
                        review={r}
                        comments={commentCounts?.get(r.saveId)}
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
                </ul>
              )}
            </section>

            {community ? (
              <section>
                <SectionTitle
                  action={
                    // Only once there's something to see: most games have no discussions, and
                    // crawlers opened the empty list of every one of them.
                    community.threads.length ? (
                      <Link
                        href={`/community?game=${game.slug}`}
                        className="text-sm font-semibold text-signal-text hover:underline"
                      >
                        {t("community.allGameThreads")} →
                      </Link>
                    ) : null
                  }
                >
                  {t("community.gameThreads")}
                </SectionTitle>
                {community.threads.length ? (
                  <div className="community-thread-list">
                    {community.threads.map((thread) => (
                      <ThreadCard key={thread.id} thread={thread} showGame={false} />
                    ))}
                  </div>
                ) : (
                  <div className="community-game-empty">
                    <span aria-hidden="true">✦</span>
                    <p>{t("community.gameThreadsEmpty")}</p>
                    {viewer ? (
                      <Link href={`/community/new?game=${game.slug}`}>
                        {t("community.newThread")} →
                      </Link>
                    ) : (
                      <SignInLink next={`/community/new?game=${game.slug}`}>
                        {t("community.newThread")} →
                      </SignInLink>
                    )}
                  </div>
                )}
              </section>
            ) : null}

            {featuring.length > 0 ? (
              <section className="md:hidden">
                <SectionTitle>{t("lists.featuring")}</SectionTitle>
                <ShelvesWithGame shelves={featuring} title={game.title} />
              </section>
            ) : null}
          </div>
        </div>

        {game.related.length > 0 ? (
          <GameRow title={t("game.related")}>
            {game.related.map((g, _i) => (
              <li key={g.id} className="snap-start">
                <GameCard game={g} />
              </li>
            ))}
          </GameRow>
        ) : null}

        <Suspense>
          <MoreGames game={game} series={series[0]} editions={game.related} viewerId={viewer?.id} />
        </Suspense>
      </article>
    </PageTransition>
  );
}

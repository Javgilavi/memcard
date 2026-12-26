import {
  countPlayedOfSeries,
  type GroupSort,
  listPlayedAmong,
  listSeriesGames,
  listSeriesToCome,
  listStatusesSince,
  type Series,
  utcDay,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { GameGrid } from "@/components/game/game-card";
import { GameRow } from "@/components/game/game-row";
import { GameToCome } from "@/components/game/game-to-come";
import { GroupHeader } from "@/components/game/group-header";
import { PlayedBar } from "@/components/game/played";
import { StartYours } from "@/components/profile/start-yours";
import { Pager } from "@/components/ui/pager";
import { TabNav } from "@/components/ui/tab-nav";
import { PageTransition } from "@/components/ui/transitions";
import { type MessageKey, t } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { firstValues, pageNumber } from "@/lib/search-params";
import { getViewer } from "@/lib/session";
import { openGraphBase } from "@/lib/site";
import { loadSeries } from "./load";

type Search = { sort?: string; page?: string };
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Search> };

const PAGE_SIZE = 60;

/** The orders to choose from. The first is the one a series is played in. */
const SORTS: [sort: GroupSort, label: MessageKey][] = [
  ["oldest", "series.inOrder"],
  ["popular", "studios.popular"],
  ["newest", "studios.newest"],
];

const pathOf = (series: Pick<Series, "slug">) => `/series/${series.slug}`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const series = await loadSeries((await params).slug);
  if (!series) return MISSING;
  const title = t("series.metaTitle", { name: series.name });
  const description = t("series.metaDescription", { name: series.name });
  return {
    title,
    description,
    alternates: { canonical: pathOf(series) },
    openGraph: { ...openGraphBase, title, description, url: pathOf(series) },
  };
}

/** A series' games in order, what's next and, for whoever is signed in, which ones they've played. */
export default async function SeriesPage({ params, searchParams }: Props) {
  const series = await loadSeries((await params).slug);
  if (!series) notFound();
  const query = firstValues(await searchParams);
  const sort = SORTS.find(([known]) => known === query.sort)?.[0] ?? "oldest";
  const page = pageNumber(query.page);
  const offset = (page - 1) * PAGE_SIZE;
  const today = utcDay();

  const href = (next: { sort?: GroupSort; page?: number }) => {
    const wanted = new URLSearchParams();
    if (next.sort && next.sort !== "oldest") wanted.set("sort", next.sort);
    if (next.page && next.page > 1) wanted.set("page", String(next.page));
    return wanted.size > 0 ? `${pathOf(series)}?${wanted}` : pathOf(series);
  };

  const db = getDb();
  const [games, next, viewer] = await Promise.all([
    listSeriesGames(db, series.id, { sort, limit: PAGE_SIZE, offset }),
    listSeriesToCome(db, series.id, today),
    getViewer(),
  ]);
  // A page past the end.
  if (games.length === 0) redirect(pathOf(series));
  const [count, played, wishes] = viewer
    ? await Promise.all([
        countPlayedOfSeries(db, viewer.id, series.id),
        listPlayedAmong(
          db,
          viewer.id,
          games.map((game) => game.id),
        ),
        listStatusesSince(db, viewer.id, today),
      ])
    : [null, undefined, null];

  return (
    <PageTransition>
      <article className="space-y-6">
        <GroupHeader
          kicker={t("series.kicker")}
          group={series}
          path={pathOf(series)}
          shareText={t("series.metaTitle", { name: series.name })}
        />
        {count && series.out > 0 ? <PlayedBar count={count} total={series.out} /> : null}
        {next.length > 0 ? (
          <GameRow title={t("series.next")}>
            {next.map((game) => (
              <li key={game.id} className="w-32 shrink-0 snap-start sm:w-36">
                <GameToCome game={game} wishes={wishes} size="md" eager within={series.name} />
              </li>
            ))}
          </GameRow>
        ) : null}
        <TabNav
          label={t("studios.sortLabel")}
          variant="pill"
          items={SORTS.map(([by, label]) => ({
            href: href({ sort: by }),
            label: t(label),
            active: by === sort,
          }))}
        />
        <GameGrid games={games} played={played} datesAfter={today} within={series.name} />
        <Pager
          page={page}
          more={offset + games.length < series.games}
          href={(to) => href({ sort, page: to })}
          shown={{ from: offset + 1, to: offset + games.length, total: series.games }}
        />
        {viewer ? null : <StartYours text={t("series.startYours")} />}
      </article>
    </PageTransition>
  );
}

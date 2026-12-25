import {
  countPlayedOfStudio,
  listPlayedAmong,
  listStudioGames,
  STUDIO_ROLES,
  STUDIO_SORTS,
  type Studio,
  type StudioRole,
  type StudioSort,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { GameGrid } from "@/components/game/game-card";
import { PlayedBar } from "@/components/game/played";
import { StartYours } from "@/components/profile/start-yours";
import { Pager } from "@/components/ui/pager";
import { Mono } from "@/components/ui/primitives";
import { ShareButton } from "@/components/ui/share-button";
import { TabNav } from "@/components/ui/tab-nav";
import { PageTransition } from "@/components/ui/transitions";
import { type MessageKey, t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { getViewer } from "@/lib/session";
import { openGraphBase } from "@/lib/site";
import { loadStudio, studioFacts } from "./load";

type Search = { as?: string; sort?: string; page?: string };
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Search> };

const PAGE_SIZE = 60;

const ROLE_LABELS: Record<StudioRole, MessageKey> = {
  developer: "studios.made",
  publisher: "studios.published",
};
const SORT_LABELS: Record<StudioSort, MessageKey> = {
  popular: "studios.popular",
  newest: "studios.newest",
  oldest: "studios.oldest",
};

const pathOf = (studio: Pick<Studio, "slug">) => `/studios/${studio.slug}`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const studio = await loadStudio((await params).slug);
  if (!studio) return {};
  const title = t("studios.metaTitle", { name: studio.name });
  const description = t("studios.metaDescription", { name: studio.name });
  return {
    title,
    description,
    alternates: { canonical: pathOf(studio) },
    openGraph: { ...openGraphBase, title, description, url: pathOf(studio) },
  };
}

/** The games a studio made or brought out and, for whoever is signed in, which ones they've played. */
export default async function StudioPage({ params, searchParams }: Props) {
  const studio = await loadStudio((await params).slug);
  if (!studio) notFound();
  const query = firstValues(await searchParams);
  const role = STUDIO_ROLES.find((known) => known === query.as);
  const sort = STUDIO_SORTS.find((known) => known === query.sort) ?? "popular";
  const page = Math.max(1, Math.min(1000, Math.trunc(Number(query.page)) || 1));
  const total = role === "developer" ? studio.made : role ? studio.published : studio.games;
  const offset = (page - 1) * PAGE_SIZE;

  const href = (next: { as?: StudioRole; sort?: StudioSort; page?: number }) => {
    const wanted = new URLSearchParams();
    if (next.as) wanted.set("as", next.as);
    if (next.sort && next.sort !== "popular") wanted.set("sort", next.sort);
    if (next.page && next.page > 1) wanted.set("page", String(next.page));
    return wanted.size > 0 ? `${pathOf(studio)}?${wanted}` : pathOf(studio);
  };

  const db = getDb();
  const [games, viewer] = await Promise.all([
    listStudioGames(db, studio.id, { role, sort, limit: PAGE_SIZE, offset }),
    getViewer(),
  ]);
  // They never did that, or a page past the end.
  if (games.length === 0) redirect(pathOf(studio));
  const [count, played] = viewer
    ? await Promise.all([
        countPlayedOfStudio(db, viewer.id, studio.id, role),
        listPlayedAmong(
          db,
          viewer.id,
          games.map((game) => game.id),
        ),
      ])
    : [null, undefined];
  // What they did with every game, or never, isn't a list of its own.
  const roles = STUDIO_ROLES.map((as) => ({
    as,
    count: as === "developer" ? studio.made : studio.published,
  })).filter(({ count }) => count > 0 && count < studio.games);

  return (
    <PageTransition>
      <article className="space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="font-mono text-xs tracking-widest text-signal-text uppercase">
              {t("studios.kicker")}
            </p>
            <h1 className="font-game text-4xl font-semibold tracking-tight break-words sm:text-5xl">
              {studio.name}
            </h1>
            <Mono className="mt-1 block">{studioFacts(studio)}</Mono>
          </div>
          <ShareButton path={pathOf(studio)} text={t("studios.metaTitle", { name: studio.name })} />
        </header>
        {count && total > 1 ? <PlayedBar count={count} total={total} /> : null}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          {roles.length > 0 ? (
            <TabNav
              label={t("studios.roles")}
              items={[
                {
                  href: href({ sort }),
                  label: t("studios.all"),
                  active: !role,
                  count: studio.games,
                },
                ...roles.map(({ as, count }) => ({
                  href: href({ as, sort }),
                  label: t(ROLE_LABELS[as]),
                  active: role === as,
                  count,
                })),
              ]}
            />
          ) : null}
          {total > 1 ? (
            <TabNav
              label={t("studios.sortLabel")}
              variant="pill"
              items={STUDIO_SORTS.map((by) => ({
                href: href({ as: role, sort: by }),
                label: t(SORT_LABELS[by]),
                active: by === sort,
              }))}
            />
          ) : null}
        </div>
        <GameGrid games={games} played={played} />
        <Pager
          page={page}
          more={offset + games.length < total}
          href={(to) => href({ as: role, sort, page: to })}
          shown={{ from: offset + 1, to: offset + games.length, total }}
        />
        {viewer ? null : <StartYours text={t("studios.startYours", { name: studio.name })} />}
      </article>
    </PageTransition>
  );
}

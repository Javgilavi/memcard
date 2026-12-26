import { type GameLike, listPlayedAmong, listStatusesAmong } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { GameCard, MiniCard, metaLine, PHONE_THUMB } from "@/components/game/game-card";
import type { Wishes } from "@/components/game/game-to-come";
import { PlayedMark } from "@/components/game/played";
import { WishButton } from "@/components/game/wish-button";
import { StartYours } from "@/components/profile/start-yours";
import { JsonLd } from "@/components/seo/json-ld";
import Link from "@/components/ui/link";
import { buttonClass, Mono } from "@/components/ui/primitives";
import { ShareButton } from "@/components/ui/share-button";
import { PageTransition } from "@/components/ui/transitions";
import { traitNames } from "@/lib/catalogue-cache";
import { t } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { getViewer } from "@/lib/session";
import { absoluteUrl, openGraphBase } from "@/lib/site";
import { loadGamesLike } from "./load";

type Props = { params: Promise<{ slug: string }> };

/** How many of the things two games share are said. */
const REASONS = 4;
/** How many other lists the end of the page leads to. */
const MORE_LISTS = 8;

const pathOf = (slug: string) => `/games-like/${slug}`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await loadGamesLike((await params).slug);
  if (!found?.alike) return MISSING;
  const { game, alike } = found;
  const about = { title: game.title, count: alike.length };
  const title = t("alike.metaTitle", about);
  const names = alike.slice(0, 3).map((other) => other.title);
  const description = t("alike.metaDescription", { ...about, names: names.join(", ") });
  return {
    title,
    description,
    alternates: { canonical: pathOf(game.slug) },
    openGraph: { ...openGraphBase, title, description, url: pathOf(game.slug) },
  };
}

/** One of the games: what it is, what it has in common with the other, and a tap to keep it. */
function Alike({
  game,
  names,
  played,
  wishes,
}: {
  game: GameLike;
  names: Map<string, string>;
  played: Map<string, number | null> | undefined;
  wishes: Wishes;
}) {
  const shared = new Set([
    ...(game.sameDeveloper ? [t("alike.sameDeveloper")] : []),
    ...game.shared.flatMap((trait) => names.get(trait) ?? []),
  ]);
  const status = wishes ? (wishes[game.id] ?? null) : undefined;
  const isPlayed = played?.has(game.id) ?? false;
  return (
    <li className="notch relative flex gap-4 border border-line bg-surface p-3 sm:p-4">
      <div className="relative w-20 shrink-0 self-start sm:w-24">
        <MiniCard
          game={game}
          className="w-full"
          sizes={`(min-width: 640px) 96px, ${PHONE_THUMB}`}
        />
        {isPlayed ? (
          <span className="absolute right-1 bottom-1 leading-none">
            <PlayedMark rating={played?.get(game.id) ?? null} />
          </span>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <h2 className="font-game text-lg leading-tight font-semibold break-words">
          <Link
            href={`/games/${game.slug}`}
            className="outline-none after:absolute after:inset-0 hover:text-signal-text focus-visible:after:outline-2"
          >
            {game.title}
          </Link>
        </h2>
        <Mono className="mt-0.5">{metaLine(game)}</Mono>
        {shared.size > 0 ? (
          <p className="mt-2 text-sm">
            <span className="text-ink-muted">{t("alike.inCommon")}</span>{" "}
            <span className="font-semibold">{[...shared].slice(0, REASONS).join(" · ")}</span>
          </p>
        ) : null}
        {game.summary ? (
          <p className="mt-1 line-clamp-3 text-sm break-words text-ink-muted">{game.summary}</p>
        ) : null}
        {/* Over the title's link, which covers the whole card. */}
        <div className="relative z-10 mt-auto flex items-end gap-2 pt-1">
          {isPlayed && !status ? null : (
            <div className="w-36">
              <WishButton gameId={game.id} title={game.title} status={status} />
            </div>
          )}
          {game.steamUrl ? (
            <a
              href={game.steamUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t("store.openOn", { store: "Steam", title: game.title })}
              className="flex min-h-9 items-center text-sm font-semibold text-ink-muted not-first:px-2 hover:text-signal-text"
            >
              Steam ↗
            </a>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/**
 * "Games like Hades": the ones that share the most with it, each with what they share and what it's
 * about. Many people arrive here from a search engine, knowing nothing else of memcard.
 */
export default async function GamesLikePage({ params }: Props) {
  const { slug } = await params;
  const found = await loadGamesLike(slug);
  if (!found) notFound();
  const { game, series, alike } = found;
  if (!alike) redirect(`/games/${game.slug}`);

  const db = getDb();
  const ids = alike.map(({ id }) => id);
  const [names, viewer] = await Promise.all([traitNames(), getViewer()]);
  const [played, wishes] = viewer
    ? await Promise.all([
        listPlayedAmong(db, viewer.id, ids),
        listStatusesAmong(db, viewer.id, ids),
      ])
    : [undefined, null];
  const title = t("alike.title", { title: game.title });

  return (
    <PageTransition>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: title,
          numberOfItems: alike.length,
          itemListElement: alike.map((other, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: other.title,
            url: absoluteUrl(`/games/${other.slug}`),
          })),
        }}
      />
      <article className="space-y-8">
        <header className="flex items-start gap-4 sm:gap-6">
          <div className="w-24 shrink-0 sm:w-36">
            <GameCard game={game} size="pick" showStore={false} eager />
          </div>
          <div className="min-w-0 flex-1 space-y-3">
            <h1 className="font-game text-3xl font-semibold tracking-tight break-words sm:text-5xl">
              {title}
            </h1>
            <p className="max-w-prose text-ink-muted">{t("alike.intro")}</p>
            {series ? (
              <p className="text-sm">
                <Link
                  href={`/series/${series.slug}`}
                  className="font-semibold text-signal-text hover:underline"
                >
                  {t("alike.series", { name: series.name, count: series.games })} →
                </Link>
              </p>
            ) : null}
            <ShareButton path={pathOf(game.slug)} text={title} />
          </div>
        </header>

        <ol className="grid gap-4 md:grid-cols-2">
          {alike.map((other) => (
            <Alike key={other.id} game={other} names={names} played={played} wishes={wishes} />
          ))}
        </ol>

        <nav aria-labelledby="more-lists">
          <h2 id="more-lists" className="mb-3 font-bold">
            {t("alike.more")}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {alike.slice(0, MORE_LISTS).map((other) => (
              <li key={other.id} className="max-w-full">
                <Link
                  href={pathOf(other.slug)}
                  className={buttonClass("secondary", "max-w-full break-words")}
                >
                  {t("alike.title", { title: other.title })}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {viewer ? null : <StartYours text={t("alike.startYours")} />}
      </article>
    </PageTransition>
  );
}

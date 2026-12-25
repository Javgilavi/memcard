import { searchGames, searchPeople, searchStudios } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { GameGrid } from "@/components/game/game-card";
import { PersonCard } from "@/components/people/person-card";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass, SectionTitle } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";

export const metadata: Metadata = { title: t("search.title") };

const PLAYERS_SHOWN = 6;

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q = "" } = firstValues(await searchParams);
  const query = q.trim();
  const db = getDb();
  const viewer = await getViewer();
  const [games, people, studios] = query
    ? await Promise.all([
        searchGames(db, query, 48),
        // One more than fits, to know whether to offer the rest.
        searchPeople(db, query, {
          viewerId: viewer?.id,
          limit: PLAYERS_SHOWN + 1,
          safety: socialAvailable(),
        }),
        searchStudios(db, query),
      ])
    : [[], [], []];

  return (
    <PageTransition>
      <div className="space-y-6">
        <h1 className="text-3xl font-bold">
          {query ? t("search.results", { query }) : t("search.title")}
        </h1>
        {studios.length > 0 ? (
          <section className="flex flex-wrap items-center gap-2">
            <h2 className="mr-1 text-sm font-semibold">{t("search.studios")}</h2>
            {studios.map((studio) => (
              <Link
                key={studio.slug}
                href={`/studios/${studio.slug}`}
                className="rounded-full border border-line bg-surface px-3 py-1 text-sm transition hover:border-ink-muted"
              >
                {studio.name}{" "}
                <span className="ml-0.5 font-mono text-[10px] text-ink-muted">{studio.games}</span>
              </Link>
            ))}
          </section>
        ) : null}
        {query && games.length + people.length + studios.length === 0 ? (
          <EmptyState
            title={t("search.noResults", { query })}
            body={t("search.noResultsHint")}
            action={
              <Link href="/games" className={buttonClass("secondary")}>
                {t("home.heroBrowse")}
              </Link>
            }
          />
        ) : (
          <GameGrid games={games} />
        )}
        {people.length > 0 ? (
          <section>
            <SectionTitle
              action={
                people.length > PLAYERS_SHOWN ? (
                  <Link
                    href={`/people?q=${encodeURIComponent(query)}`}
                    className="text-sm font-semibold text-signal-text hover:underline"
                  >
                    {t("search.morePlayers")} →
                  </Link>
                ) : null
              }
            >
              {t("search.players")}
            </SectionTitle>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {people.slice(0, PLAYERS_SHOWN).map((person) => (
                <li key={person.id}>
                  <PersonCard person={person} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </PageTransition>
  );
}

import { searchGames } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import Link from "next/link";
import { GameGrid } from "@/components/game/game-card";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClass } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("search.title") };

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q = "" } = await searchParams;
  const query = q.trim();
  const games = query ? await searchGames(getDb(), query, 36) : [];

  return (
    <PageTransition>
      <div className="space-y-6">
        <h1 className="text-3xl font-bold">
          {query ? t("search.results", { query }) : t("search.title")}
        </h1>
        {query && games.length === 0 ? (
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
          <GameGrid games={games} morph />
        )}
      </div>
    </PageTransition>
  );
}

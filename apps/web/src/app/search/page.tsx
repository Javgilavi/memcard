import { searchGames } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import Link from "next/link";
import { Cover } from "@/components/cover";
import { formatYear } from "@/lib/format";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("search.title") };

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q = "" } = await searchParams;
  const query = q.trim();
  const games = query ? await searchGames(getDb(), query, 30) : [];

  return (
    <div>
      <h1 className="mb-6 text-3xl font-bold">
        {query ? t("search.results", { query }) : t("search.title")}
      </h1>
      {query && games.length === 0 ? (
        <p className="text-ink-muted">{t("search.noResults", { query })}</p>
      ) : null}
      <ul className="divide-y divide-line">
        {games.map((g) => (
          <li key={g.id} className="flex items-center gap-4 py-3">
            <Cover game={g} size="sm" link={false} />
            <Link
              href={`/games/${g.slug}`}
              className="font-display text-lg font-bold hover:text-signal-text"
            >
              {g.title}
            </Link>
            <span className="font-mono text-xs text-ink-muted">
              {formatYear(g.firstReleasedOn)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

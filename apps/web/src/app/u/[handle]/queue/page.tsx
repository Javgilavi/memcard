import { type LibrarySort, type LibraryStatus, listByStatus, statusSchema } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Cover } from "@/components/cover";
import { Mono } from "@/components/ui";
import { formatDate, formatYear } from "@/lib/format";
import { t } from "@/lib/i18n";
import { loadProfile } from "../load";

const TABS: LibraryStatus[] = ["queued", "wishlist", "playing", "paused", "finished", "dropped"];
const SORTS: { value: LibrarySort; label: string }[] = [
  { value: "added", label: t("queue.sortAdded") },
  { value: "title", label: t("queue.sortTitle") },
  { value: "release", label: t("queue.sortRelease") },
];

type Props = {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ status?: string; sort?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await loadProfile((await params).handle);
  return profile ? { title: t("queue.title", { name: profile.name }) } : {};
}

export default async function QueuePage({ params, searchParams }: Props) {
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const query = await searchParams;
  const status = statusSchema.catch("queued").parse(query.status);
  const sort = SORTS.find((s) => s.value === query.sort)?.value ?? "added";
  const games = await listByStatus(getDb(), profile.id, status, { sort });
  const href = (next: { status?: string; sort?: string }) =>
    `?${new URLSearchParams({ status, sort, ...next }).toString()}`;

  return (
    <div className="space-y-6">
      <h2 className="sr-only">{t("queue.title", { name: profile.name })}</h2>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <nav className="flex flex-wrap gap-1" aria-label={t("game.status")}>
          {TABS.map((tab) => (
            <Link
              key={tab}
              href={href({ status: tab })}
              aria-current={tab === status ? "page" : undefined}
              className={`rounded-sm px-3 py-1.5 text-sm font-semibold ${tab === status ? "bg-ink text-paper" : "text-ink-muted hover:text-ink"}`}
            >
              {t(`status.${tab}`)}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2 text-sm">
          <span className="text-ink-muted">{t("queue.sort")}:</span>
          {SORTS.map((s) => (
            <Link
              key={s.value}
              href={href({ sort: s.value })}
              aria-current={s.value === sort ? "true" : undefined}
              className={
                s.value === sort ? "font-semibold underline" : "text-ink-muted hover:text-ink"
              }
            >
              {s.label}
            </Link>
          ))}
        </div>
      </div>
      {games.length === 0 ? (
        <p className="text-ink-muted">{t("queue.empty")}</p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {games.map((g) => (
            <li key={g.id} className="flex items-center gap-4 py-2">
              <Cover game={g} size="sm" link={false} />
              <Link
                href={`/games/${g.slug}`}
                className="min-w-0 flex-1 font-display font-bold hover:text-signal-text"
              >
                {g.title}
              </Link>
              <Mono>{formatYear(g.firstReleasedOn)}</Mono>
              <Mono className="hidden sm:inline">{formatDate(g.since, "short")}</Mono>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

import { type LibrarySort, type LibraryStatus, listByStatus, statusSchema } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GameGrid } from "@/components/game/game-card";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClass } from "@/components/ui/primitives";
import { TabNav } from "@/components/ui/tab-nav";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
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
  const [games, viewer] = await Promise.all([
    listByStatus(getDb(), profile.id, status, { sort }),
    getViewer(),
  ]);
  const isMe = viewer?.id === profile.id;
  const href = (next: { status?: string; sort?: string }) =>
    `?${new URLSearchParams({ status, sort, ...next }).toString()}`;

  return (
    <PageTransition>
      <div className="space-y-6">
        <h2 className="sr-only">{t("queue.title", { name: profile.name })}</h2>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <TabNav
            label={t("game.status")}
            variant="pill"
            items={TABS.map((tab) => ({
              href: href({ status: tab }),
              label: t(`status.${tab}`),
              active: tab === status,
            }))}
          />
          <TabNav
            label={t("queue.sort")}
            items={SORTS.map((s) => ({
              href: href({ sort: s.value }),
              label: s.label,
              active: s.value === sort,
            }))}
          />
        </div>
        {isMe && (status === "queued" || status === "paused") && games.length > 0 ? (
          <Link href="/next" className={buttonClass("secondary")}>
            {t("picker.link")}
          </Link>
        ) : null}
        {games.length === 0 ? (
          <EmptyState title={t("queue.empty")} body={t("queue.emptyHint")} />
        ) : (
          <GameGrid games={games} />
        )}
      </div>
    </PageTransition>
  );
}

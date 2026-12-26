import { getGamesByIds, listUserLists } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ListCard } from "@/components/list/list-card";
import { ListForm } from "@/components/list/list-form";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { firstValues } from "@/lib/search-params";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { loadProfile } from "../../load";
import { createListAction } from "../../shelves/actions";

type Props = {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ add?: string; new?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await loadProfile((await params).handle);
  return profile ? { title: t("lists.title", { name: profile.name }) } : MISSING;
}

/** A player's lists; on your own, a form to start a new one (with a game, from its page). */
export default async function ListsPage({ params, searchParams }: Props) {
  if (!socialAvailable()) notFound();
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const db = getDb();
  const viewer = await getViewer();
  const lists = await listUserLists(db, profile.id, viewer?.id);
  const isMe = viewer?.id === profile.id;
  const { add, new: fresh } = firstValues(await searchParams);
  const [starting] = isMe && add ? await getGamesByIds(db, [add]).catch(() => []) : [];
  const base = `/u/${encodeURIComponent(profile.handle)}/shelves`;

  return (
    <PageTransition>
      <div className="space-y-8">
        <h2 className="sr-only">{t("lists.title", { name: profile.name })}</h2>
        {isMe ? (
          <details
            open={Boolean(starting || fresh) || lists.length === 0}
            className="notch border border-line bg-surface/70 p-4"
          >
            <summary className="cursor-pointer font-semibold">
              {starting ? t("lists.newWith", { title: starting.title }) : t("lists.new")}
            </summary>
            <div className="mt-4 max-w-lg">
              <ListForm
                action={createListAction.bind(null, starting?.id ?? null)}
                submitLabel={t("lists.create")}
                idPrefix="new-list"
              />
            </div>
          </details>
        ) : null}
        {lists.length === 0 ? (
          <EmptyState title={t("lists.empty")} body={isMe ? t("lists.emptyMine") : undefined} />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {lists.map((list) => (
              <li key={list.id}>
                <ListCard list={list} href={`${base}/${list.id}`} />
              </li>
            ))}
          </ul>
        )}
        <p>
          <Link
            href="/shelves"
            className="inline-flex min-h-6 items-center text-sm font-semibold text-signal-text hover:underline"
          >
            {t("shelves.discover")} →
          </Link>
        </p>
      </div>
    </PageTransition>
  );
}

import { listPlayedAmong } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BringTicks } from "@/components/checklists/bring-ticks";
import { Checklist } from "@/components/checklists/checklist";
import { ProfileBar } from "@/components/profile/profile-bar";
import Link from "@/components/ui/link";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { getViewer } from "@/lib/session";
import { openGraphBase } from "@/lib/site";
import { canBeTicked, loadList, shelfPath } from "../../load";

type Props = { params: Promise<{ handle: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle, id } = await params;
  const loaded = await loadList(handle, id);
  if (!loaded) return MISSING;
  const { profile, list } = loaded;
  const shelf = shelfPath(profile.handle, list.id);
  const title = t("checklists.shelfTitle", { shelf: list.title });
  const description = t("checklists.shelfDescription", {
    total: list.items.length,
    name: profile.name,
  });
  return {
    title,
    description,
    // The same games as on the shelf, and nothing to read: searches lead there.
    alternates: { canonical: shelf },
    robots: { index: false },
    openGraph: { ...openGraphBase, title, description, url: `${shelf}/played` },
  };
}

/** A player's shelf as games to tick, for anyone they dare: how many of them have you played? */
export default async function ShelfChecklistPage({ params }: Props) {
  const { handle, id } = await params;
  const [loaded, viewer] = await Promise.all([loadList(handle, id), getViewer()]);
  if (!loaded) notFound();
  const { profile, list } = loaded;
  const shelf = shelfPath(profile.handle, list.id);
  // Its owner made it private or took games out since it was shared.
  if (!canBeTicked(list)) redirect(shelf);
  const played = viewer
    ? await listPlayedAmong(
        getDb(),
        viewer.id,
        list.items.map((game) => game.id),
      )
    : null;
  const noun = t("checklists.noun.100-games");

  return (
    <PageTransition>
      <article className="space-y-8">
        <ProfileBar profile={profile} />
        <header className="max-w-3xl">
          <p className="font-game text-lg leading-tight font-semibold break-words">
            <Link href={shelf} className="text-signal-text underline">
              {list.title}
            </Link>
          </p>
          <h1 className="mt-2 text-3xl font-bold text-balance sm:text-4xl">
            {t("checklists.title", { total: list.items.length, noun })}
          </h1>
          <p className="mt-2 text-ink-muted">{t("checklists.lead")}</p>
        </header>
        {viewer ? <BringTicks /> : null}
        <Checklist
          page={`${shelf}/played`}
          noun={noun}
          shelf={list.title}
          games={list.items}
          player={
            viewer && played ? { handle: viewer.handle, played: [...played.keys()] } : undefined
          }
        />
      </article>
    </PageTransition>
  );
}

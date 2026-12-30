import { listChecklists, listPlayedAmong } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { BringTicks } from "@/components/checklists/bring-ticks";
import { checklistPath } from "@/components/checklists/path";
import { MiniCard } from "@/components/game/game-card";
import { BrowseTabs } from "@/components/layout/browse-tabs";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { ProgressBar } from "@/components/ui/progress-bar";
import { PageTransition } from "@/components/ui/transitions";
import { wordsFor } from "@/lib/checklists";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { openGraphBase } from "@/lib/site";

const title = t("checklists.indexTitle");
const description = t("checklists.indexDescription");

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/checklists" },
  openGraph: { ...openGraphBase, title, description, url: "/checklists" },
};

/** Covers that say what a list is about. */
const COVERS = 5;

/** The checklists: lists of games to tick. Players see how far they are in each. */
export default async function ChecklistsPage() {
  const db = getDb();
  const [viewer, checklists] = await Promise.all([getViewer(), listChecklists(db)]);
  const played = viewer
    ? await listPlayedAmong(
        db,
        viewer.id,
        checklists.flatMap(({ games }) => games.map((game) => game.id)),
      )
    : null;

  return (
    <PageTransition>
      {viewer ? <BringTicks /> : null}
      <BrowseTabs active="checklists" />
      <header className="mt-6 max-w-2xl">
        <h1 className="text-3xl font-bold sm:text-4xl">{title}</h1>
        <p className="mt-2 text-ink-muted">{t("checklists.indexLead")}</p>
      </header>
      <ul className="mt-6 grid gap-4 md:grid-cols-2">
        {checklists.map((checklist) => {
          const { games } = checklist;
          const count = played ? games.filter((game) => played.has(game.id)).length : 0;
          return (
            <li
              key={checklist.id}
              className="notch relative border border-line bg-surface p-4 sm:p-5"
            >
              <h2 className="font-game text-2xl leading-tight font-semibold">
                <Link
                  href={checklistPath(checklist.id)}
                  className="outline-none after:absolute after:inset-0 hover:text-signal-text focus-visible:after:outline-2"
                >
                  {wordsFor(checklist.id).name}
                </Link>
              </h2>
              <div aria-hidden="true" className="mt-3 flex gap-2">
                {games.slice(0, COVERS).map((game) => (
                  <MiniCard key={game.id} game={game} className="w-12 sm:w-14" />
                ))}
              </div>
              {played ? (
                <div className="mt-3 flex items-center gap-3 text-sm text-ink-muted">
                  <p className="shrink-0">{t("checklists.youHave", { count })}</p>
                  <ProgressBar done={count} total={games.length} className="flex-1" />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <aside className="notch mt-4 flex flex-wrap items-center justify-between gap-4 border border-line bg-surface p-5">
        <div className="max-w-prose">
          <h2 className="font-bold">{t("checklists.ownTitle")}</h2>
          <p className="mt-1 text-ink-muted">{t("checklists.ownBody")}</p>
        </div>
        <Link
          href={viewer ? `/u/${viewer.handle}/shelves?new=1` : "/sign-up"}
          className={buttonClass("secondary")}
        >
          {viewer ? t("lists.new") : t("home.pitchCta")}
        </Link>
      </aside>
    </PageTransition>
  );
}

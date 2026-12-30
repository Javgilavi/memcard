import { CHECKLIST_IDS, listPlayedAmong } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BringTicks } from "@/components/checklists/bring-ticks";
import { Checklist } from "@/components/checklists/checklist";
import { checklistPath } from "@/components/checklists/path";
import { JsonLd } from "@/components/seo/json-ld";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { wordsFor } from "@/lib/checklists";
import { t } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { getViewer } from "@/lib/session";
import { absoluteUrl, openGraphBase } from "@/lib/site";
import { loadChecklist } from "./load";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const checklist = await loadChecklist((await params).id);
  if (!checklist) return MISSING;
  const { title, total, noun } = wordsFor(checklist.id);
  const names = checklist.games.slice(0, 3).map((game) => game.title);
  const description = t("checklists.description", { names: names.join(", "), total, noun });
  const path = checklistPath(checklist.id);
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { ...openGraphBase, title, description, url: path },
  };
}

/** Games to tick, for anyone: how many of them have you played? */
export default async function ChecklistPage({ params }: Props) {
  const checklist = await loadChecklist((await params).id);
  if (!checklist) notFound();
  const { id, games } = checklist;
  const { title, noun } = wordsFor(checklist.id);
  const viewer = await getViewer();
  const played = viewer
    ? await listPlayedAmong(
        getDb(),
        viewer.id,
        games.map((game) => game.id),
      )
    : null;

  return (
    <PageTransition>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: title,
          numberOfItems: games.length,
          itemListElement: games.map((game, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: game.title,
            url: absoluteUrl(`/games/${game.slug}`),
          })),
        }}
      />
      <article className="space-y-8">
        <header className="max-w-3xl">
          <h1 className="text-3xl font-bold text-balance sm:text-4xl">{title}</h1>
          <p className="mt-2 text-ink-muted">{t("checklists.lead")}</p>
        </header>
        {viewer ? <BringTicks /> : null}
        <Checklist
          page={checklistPath(id)}
          noun={noun}
          games={games}
          player={
            viewer && played ? { handle: viewer.handle, played: [...played.keys()] } : undefined
          }
        />
        <nav aria-labelledby="more-checklists">
          <h2 id="more-checklists" className="mb-3 font-bold">
            {t("checklists.more")}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {CHECKLIST_IDS.filter((other) => other !== id).map((other) => (
              <li key={other} className="max-w-full">
                <Link
                  href={checklistPath(other)}
                  className={buttonClass("secondary", "max-w-full")}
                >
                  {wordsFor(other).name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </article>
    </PageTransition>
  );
}

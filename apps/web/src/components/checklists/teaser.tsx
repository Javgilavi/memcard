import { listChecklists } from "@memcard/core";
import { getDb } from "@memcard/db";
import { wordsFor } from "@/lib/checklists";
import { t } from "@/lib/i18n";
import { MiniCard } from "../game/game-card";
import Link from "../ui/link";
import { buttonClass } from "../ui/primitives";
import { checklistPath } from "./path";

const LIST = "100-games";
/** A row of them on a computer; on phones it goes on past the edge. */
const COVERS = 10;

/** The way to the first checklist, for visitors: there's something to do before signing up. */
export async function ChecklistTeaser() {
  const [checklist] = await listChecklists(getDb(), [LIST]);
  return (
    <section
      aria-labelledby="checklist-teaser"
      className="notch border border-line bg-surface px-6 py-6 sm:px-10 sm:py-8"
    >
      <h2 id="checklist-teaser" className="text-2xl font-bold text-balance sm:text-3xl">
        {wordsFor(LIST).title}
      </h2>
      <p className="mt-2 text-ink-muted">{t("checklists.teaserLead")}</p>
      <div aria-hidden="true" className="mt-4 flex items-start gap-2 overflow-hidden">
        {checklist?.games.slice(0, COVERS).map((game) => (
          <MiniCard key={game.id} game={game} className="w-14 shrink-0 sm:w-16" />
        ))}
      </div>
      <Link href={checklistPath(LIST)} className={buttonClass("primary", "mt-4")}>
        {t("checklists.teaserStart")}
      </Link>
    </section>
  );
}

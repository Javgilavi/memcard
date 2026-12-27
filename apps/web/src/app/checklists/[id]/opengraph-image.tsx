import { wordsFor } from "@/lib/checklists";
import { renderGamesCard } from "@/lib/games-card";
import { t } from "@/lib/i18n";
import { CARD_SIZE, cardNotFound } from "@/lib/share-card";
import { loadChecklist } from "./load";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");

/** The card shown when a checklist is shared: its name, the question and its first covers. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const checklist = await loadChecklist((await params).id);
  if (!checklist) return cardNotFound();
  return renderGamesCard({
    title: wordsFor(checklist.id).name,
    line: t("checklists.indexTitle"),
    games: checklist.games,
  });
}

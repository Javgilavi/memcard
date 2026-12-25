import { listStudioGames } from "@memcard/core";
import { getDb } from "@memcard/db";
import { groupFacts } from "@/components/game/group-header";
import { renderGamesCard } from "@/lib/games-card";
import { t } from "@/lib/i18n";
import { CARD_SIZE, cardNotFound } from "@/lib/share-card";
import { loadStudio } from "./load";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");

/** The card shown when a studio is shared: its name and its best-known games. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const studio = await loadStudio((await params).slug);
  if (!studio) return cardNotFound();
  return renderGamesCard({
    title: studio.name,
    plainTitle: studio.slug,
    line: groupFacts(studio),
    games: await listStudioGames(getDb(), studio.id, { limit: 40 }),
  });
}

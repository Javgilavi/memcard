import { listSeriesGames } from "@memcard/core";
import { getDb } from "@memcard/db";
import { groupFacts } from "@/components/game/group-header";
import { renderGamesCard } from "@/lib/games-card";
import { t } from "@/lib/i18n";
import { CARD_SIZE, cardNotFound } from "@/lib/share-card";
import { loadSeries } from "./load";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");

/** The card shown when a series is shared: its name and its best-known games. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const series = await loadSeries((await params).slug);
  if (!series) return cardNotFound();
  return renderGamesCard({
    title: series.name,
    plainTitle: series.slug,
    line: groupFacts(series),
    games: await listSeriesGames(getDb(), series.id, { sort: "popular", limit: 40 }),
  });
}

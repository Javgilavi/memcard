import { gameCount } from "@/components/list/list-card";
import { formatMonth } from "@/lib/format";
import { renderGamesCard } from "@/lib/games-card";
import { t } from "@/lib/i18n";
import { CARD_SIZE, cardNotFound } from "@/lib/share-card";
import { loadMonth } from "./load";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");

/** The card shown when a month is shared: its best-known games. */
export default async function Image({ params }: { params: Promise<{ month: string }> }) {
  const found = await loadMonth((await params).month);
  if (!found) return cardNotFound();
  return renderGamesCard({
    title: t("calendar.monthTitle", { month: formatMonth(found.month) }),
    line: gameCount(found.total),
    games: found.games,
  });
}

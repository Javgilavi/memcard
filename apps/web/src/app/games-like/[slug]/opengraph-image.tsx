import { renderGamesCard } from "@/lib/games-card";
import { t } from "@/lib/i18n";
import { CARD_SIZE, cardNotFound } from "@/lib/share-card";
import { loadGamesLike } from "./load";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");

/** The card shown when a list of games like one is shared: which game, and the closest to it. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const found = await loadGamesLike((await params).slug);
  if (!found?.alike) return cardNotFound();
  return renderGamesCard({
    title: t("alike.title", { title: found.game.title }),
    plainTitle: found.game.slug,
    line: t("alike.intro"),
    games: found.alike,
  });
}

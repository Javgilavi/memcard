import { listMostAwaited, utcDay } from "@memcard/core";
import { getDb } from "@memcard/db";
import { renderGamesCard } from "@/lib/games-card";
import { t } from "@/lib/i18n";
import { CARD_SIZE } from "@/lib/share-card";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");
// What people wait for changes: not drawn once and for all when the site is built.
export const dynamic = "force-dynamic";

/** The card shown when the release calendar is shared: the games people wait for most. */
export default async function Image() {
  return renderGamesCard({
    title: t("calendar.title"),
    line: t("calendar.cardLine"),
    games: await listMostAwaited(getDb(), utcDay(), 8),
  });
}

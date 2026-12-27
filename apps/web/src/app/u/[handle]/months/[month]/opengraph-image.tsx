import { getMonthInReview, isPlayMonth } from "@memcard/core";
import { getDb } from "@memcard/db";
import { artFirst } from "@/lib/cover-image";
import { formatMonth } from "@/lib/format";
import { t } from "@/lib/i18n";
import { monthName } from "@/lib/months";
import {
  CARD_SIZE,
  CardLayout,
  cardNotFound,
  coverForCard,
  FramedCover,
  Muted,
  renderPlayerCard,
  SIGNAL,
  Title,
  truncate,
} from "@/lib/share-card";
import { yearGames, yearNumbers } from "@/lib/wrapped";
import { loadProfile } from "../../load";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");

/** The card shown when a month in games is shared: the month, the numbers and its best covers. */
export default async function Image({
  params,
}: {
  params: Promise<{ handle: string; month: string }>;
}) {
  const { handle, month } = await params;
  const profile = isPlayMonth(month) ? await loadProfile(handle) : null;
  if (!profile) return cardNotFound();
  const review = await getMonthInReview(getDb(), profile.id, month);
  const withArt = artFirst(yearGames(review)).slice(0, 5);
  const art = await Promise.all(withArt.map((game) => coverForCard(game, 150)));
  const shown = withArt.flatMap((game, i) => (art[i] ? [{ game, src: art[i] }] : []));
  return renderPlayerCard((text) => (
    <CardLayout>
      <div style={{ fontFamily: "Pixelify", fontSize: 110, lineHeight: 1, color: SIGNAL }}>
        {monthName(month)}
      </div>
      <Title size={44}>
        {t("month.title", {
          name: truncate(text(profile.name) || `@${profile.handle}`, 24),
          month: formatMonth(month),
        })}
      </Title>
      <Muted>
        {review.saves === 0
          ? t("month.emptyTitle", { month: formatMonth(month) })
          : yearNumbers(review)}
      </Muted>
      {shown.length > 0 ? (
        <div style={{ display: "flex", gap: 18 }}>
          {shown.map(({ game, src }) => (
            <FramedCover key={game.id} src={src} genre={game.primaryGenre} width={150} />
          ))}
        </div>
      ) : null}
    </CardLayout>
  ));
}

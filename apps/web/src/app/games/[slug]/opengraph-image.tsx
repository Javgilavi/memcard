import { formatAverage, getGameStats } from "@memcard/core";
import { getDb } from "@memcard/db";
import { cachedGame } from "@/lib/catalogue-cache";
import { formatYear } from "@/lib/format";
import { t } from "@/lib/i18n";
import {
  Blocks,
  CARD_SIZE,
  CardLayout,
  cardNotFound,
  coverForCard,
  FramedCover,
  Muted,
  renderCard,
  Title,
} from "@/lib/share-card";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");

/** The card shown when a game page is shared: cover, title, year and average rating. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const game = await cachedGame((await params).slug);
  if (!game) return cardNotFound();
  const [stats, cover] = await Promise.all([
    getGameStats(getDb(), game.id),
    coverForCard(game.coverUrl, 330),
  ]);
  const average = formatAverage(stats?.ratingAvg ?? null);
  const genre = game.genres.find((g) => g.slug === game.primaryGenre)?.name;
  return renderCard((text) => (
    <CardLayout aside={<FramedCover src={cover} genre={game.primaryGenre} width={330} />}>
      <Title>{text(game.title) || game.slug}</Title>
      <Muted>{[formatYear(game.firstReleasedOn), genre].filter(Boolean).join(" · ")}</Muted>
      <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 18 }}>
        <Blocks rating={stats?.ratingAvg ? Math.round(stats.ratingAvg) : null} />
        <Muted>
          {stats?.ratingCount && average
            ? t("share.ratings", { avg: average, count: stats.ratingCount })
            : t("share.noRatings")}
        </Muted>
      </div>
    </CardLayout>
  ));
}

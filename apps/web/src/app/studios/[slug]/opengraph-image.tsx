import { listStudioGames } from "@memcard/core";
import { getDb } from "@memcard/db";
import { t } from "@/lib/i18n";
import {
  CARD_SIZE,
  CardLayout,
  cardNotFound,
  coverForCard,
  FramedCover,
  Muted,
  renderCard,
  Title,
  truncate,
} from "@/lib/share-card";
import { loadStudio, studioFacts } from "./load";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");

/** The card shown when a studio is shared: its name and its best-known games. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const studio = await loadStudio((await params).slug);
  if (!studio) return cardNotFound();
  // Only games with art: a blank frame on a shared card looks broken.
  const games = (await listStudioGames(getDb(), studio.id, { limit: 40 }))
    .filter((game) => game.coverUrl)
    .slice(0, 5);
  const art = await Promise.all(games.map((game) => coverForCard(game.coverUrl, 180)));
  const shown = games.flatMap((game, i) => (art[i] ? [{ game, src: art[i] }] : []));
  return renderCard((text) => (
    <CardLayout>
      <Title size={72}>{truncate(text(studio.name) || studio.slug, 48)}</Title>
      <Muted>{studioFacts(studio)}</Muted>
      {shown.length > 0 ? (
        <div style={{ display: "flex", gap: 20, marginTop: 14 }}>
          {shown.map(({ game, src }) => (
            <FramedCover key={game.id} src={src} genre={game.primaryGenre} width={180} />
          ))}
        </div>
      ) : null}
    </CardLayout>
  ));
}

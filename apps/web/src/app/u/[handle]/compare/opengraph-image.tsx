import { t } from "@/lib/i18n";
import {
  CARD_SIZE,
  CardLayout,
  cardNotFound,
  coverForCard,
  FramedCover,
  Muted,
  renderPlayerCard,
  Title,
  truncate,
} from "@/lib/share-card";
import { loadFavourites, loadProfile } from "../load";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");

/** The card shown when someone sends their link around: whose taste it is, and what they love. */
export default async function Image({ params }: { params: Promise<{ handle: string }> }) {
  const profile = await loadProfile((await params).handle);
  if (!profile) return cardNotFound();
  const favourites = await loadFavourites(profile);
  const covers = await Promise.all(favourites.map((game) => coverForCard(game.coverUrl, 150)));
  return renderPlayerCard((text) => (
    <CardLayout>
      <div
        style={{
          fontFamily: "Inter",
          fontWeight: 700,
          fontSize: 120,
          lineHeight: 1,
          letterSpacing: -4,
          color: "#cf3c22",
        }}
      >
        ?%
      </div>
      <Title size={52}>
        {t("compare.metaTitle", {
          name: truncate(text(profile.name) || `@${profile.handle}`, 24),
        })}
      </Title>
      <Muted>{t("compare.cardBody")}</Muted>
      <div style={{ display: "flex", gap: 22, marginTop: 8 }}>
        {favourites.map((game, i) => (
          <FramedCover
            key={game.id}
            src={covers[i] ?? null}
            genre={game.primaryGenre}
            width={118}
          />
        ))}
      </div>
    </CardLayout>
  ));
}

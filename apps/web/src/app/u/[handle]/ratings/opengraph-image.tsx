import { listRatingTiers } from "@memcard/core";
import { getDb } from "@memcard/db";
import { t } from "@/lib/i18n";
import {
  Blocks,
  CARD_SIZE,
  CardLayout,
  cardNotFound,
  coverForCard,
  FramedCover,
  renderPlayerCard,
  Title,
  truncate,
} from "@/lib/share-card";
import { loadProfile } from "../load";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");

/** What fits on the card: the best two ratings given, and this many games of each. */
const TIERS = 2;
const EACH = 7;

/** The card shown when a player's ratings are shared: their best games, a row for each rating. */
export default async function Image({ params }: { params: Promise<{ handle: string }> }) {
  const profile = await loadProfile((await params).handle);
  if (!profile) return cardNotFound();
  const tiers = (await listRatingTiers(getDb(), profile.id, { each: EACH })).slice(0, TIERS);
  if (tiers.length === 0) return cardNotFound();
  const covers = await Promise.all(
    tiers.map((tier) => Promise.all(tier.games.map((game) => coverForCard(game.coverUrl, 104)))),
  );
  return renderPlayerCard((text) => (
    <CardLayout>
      <Title size={48}>
        {t("ratings.title", { name: truncate(text(profile.name) || `@${profile.handle}`, 24) })}
      </Title>
      <div style={{ display: "flex", flexDirection: "column", gap: 20, marginTop: 12 }}>
        {tiers.map((tier, row) => (
          <div key={tier.rating} style={{ display: "flex", alignItems: "center", gap: 28 }}>
            <Blocks rating={tier.rating} size={24} />
            <div style={{ display: "flex", gap: 14 }}>
              {tier.games.map((game, i) => (
                <FramedCover
                  key={game.id}
                  src={covers[row]?.[i] ?? null}
                  genre={game.primaryGenre}
                  width={98}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </CardLayout>
  ));
}

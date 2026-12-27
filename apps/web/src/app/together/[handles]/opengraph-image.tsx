import { listGamesTogether } from "@memcard/core";
import { getDb } from "@memcard/db";
import { t } from "@/lib/i18n";
import { namesOf } from "@/lib/names";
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
import { loadParty } from "@/lib/together";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");

/** The card shown when someone sends the link around: who's asking, and games they have for it. */
export default async function Image({ params }: { params: Promise<{ handles: string }> }) {
  const people = await loadParty((await params).handles, null);
  if (people.length === 0) return cardNotFound();
  const { all } = await listGamesTogether(
    getDb(),
    people.map(({ id }) => id),
    { limit: 4 },
  );
  const covers = await Promise.all(all.map(({ game }) => coverForCard(game.coverUrl, 180)));
  return renderPlayerCard((text) => (
    <CardLayout>
      <Title size={60}>
        {t("together.visitorTitle", {
          names: namesOf(
            people.map(({ name, handle }) => ({ name: truncate(text(name) || `@${handle}`, 20) })),
          ),
        })}
      </Title>
      <Muted>{t("together.cardBody")}</Muted>
      <div style={{ display: "flex", gap: 22, marginTop: 8 }}>
        {all.map(({ game }, i) => (
          <FramedCover
            key={game.id}
            src={covers[i] ?? null}
            genre={game.primaryGenre}
            width={150}
          />
        ))}
      </div>
    </CardLayout>
  ));
}

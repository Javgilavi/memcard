import { getSave } from "@memcard/core";
import { getDb } from "@memcard/db";
import { z } from "zod";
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
  Quote,
  renderPlayerCard,
  Title,
  truncate,
} from "@/lib/share-card";
import { socialAvailable } from "@/lib/social-availability";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");

/** The card shown when a save is shared: whose it is, their rating and a slice of the review. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const save = z.uuid().safeParse(id).success
    ? await getSave(getDb(), id, { safety: socialAvailable() })
    : null;
  if (!save) return cardNotFound();
  const cover = await coverForCard(save.game.coverUrl, 330);
  return renderPlayerCard((text) => {
    const name = truncate(text(save.author.name) || `@${save.author.handle}`, 40);
    return (
      <CardLayout aside={<FramedCover src={cover} genre={save.game.primaryGenre} width={330} />}>
        <Muted>
          {save.rating
            ? t("share.gave", { name, rating: save.rating / 2 })
            : t("share.played", { name })}
        </Muted>
        <Title size={56}>{text(save.game.title) || save.game.slug}</Title>
        <Muted size={24}>{formatYear(save.game.firstReleasedOn)}</Muted>
        {save.rating ? <Blocks rating={save.rating} /> : null}
        {save.review ? (
          save.review.hasSpoilers ? (
            <Muted>{t("share.spoilers")}</Muted>
          ) : text(save.review.body) ? (
            <Quote>{truncate(text(save.review.body), 150)}</Quote>
          ) : null
        ) : null}
      </CardLayout>
    );
  });
}

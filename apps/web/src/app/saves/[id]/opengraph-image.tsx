import { getSave } from "@memcard/core";
import { getDb } from "@memcard/db";
import { z } from "zod";
import { formatYear } from "@/lib/format";
import { t } from "@/lib/i18n";
import {
  Blocks,
  CARD_SIZE,
  CardLayout,
  coverForCard,
  FramedCover,
  Muted,
  Quote,
  renderCard,
  Title,
  truncate,
} from "@/lib/share-card";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = "memcard";

/** The card shown when a save is shared: whose it is, their rating and a slice of the review. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const save = z.uuid().safeParse(id).success ? await getSave(getDb(), id) : null;
  if (!save) return renderCard(<CardLayout>{null}</CardLayout>);
  const cover = await coverForCard(save.game.coverUrl, 330);
  const name = truncate(save.author.name, 40);
  return renderCard(
    <CardLayout aside={<FramedCover src={cover} genre={save.game.primaryGenre} width={330} />}>
      <Muted>
        {save.rating
          ? t("share.gave", { name, rating: `${save.rating / 2}/5` })
          : t("share.played", { name })}
      </Muted>
      <Title size={56}>{save.game.title}</Title>
      <Muted size={24}>{formatYear(save.game.firstReleasedOn)}</Muted>
      {save.rating ? <Blocks rating={save.rating} /> : null}
      {save.review ? (
        save.review.hasSpoilers ? (
          <Muted>{t("share.spoilers")}</Muted>
        ) : (
          <Quote>{truncate(save.review.body, 150)}</Quote>
        )
      ) : null}
    </CardLayout>,
  );
}

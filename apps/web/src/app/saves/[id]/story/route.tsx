import { formatBlocks, getSave } from "@memcard/core";
import { getDb } from "@memcard/db";
import { z } from "zod";
import { formatDate, formatYear } from "@/lib/format";
import { t } from "@/lib/i18n";
import {
  Blocks,
  cardNotFound,
  coverForCard,
  FramedCover,
  Muted,
  Quote,
  renderPlayerCard,
  STORY_SIZE,
  StoryLayout,
  Title,
  truncate,
} from "@/lib/share-card";
import { siteOrigin } from "@/lib/site";
import { socialAvailable } from "@/lib/social-availability";

/** A play as a tall picture, to post as a story. The save's StoryButton asks for it. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const save = z.uuid().safeParse(id).success
    ? await getSave(getDb(), id, { safety: socialAvailable() })
    : null;
  if (!save) return cardNotFound();
  const { game, author, rating } = save;
  const review = save.review && !save.review.hasSpoilers ? save.review.body : "";
  // What they wrote needs room, and so does a title of three lines. The cover takes the rest.
  const crowded = game.title.length > 30 && review.length > 120;
  const width = crowded ? 390 : review ? 480 : 640;
  // A blank frame on a shared picture looks broken: no art, no frame.
  const cover = await coverForCard(game.coverUrl, width);
  const minutes = save.sessions.reduce((sum, session) => sum + (session.minutes ?? 0), 0);
  const facts = [
    save.finishedOn ? t("story.finished", { date: formatDate(save.finishedOn, "short") }) : null,
    save.platform,
    minutes >= 60 ? t("story.hours", { hours: Math.round(minutes / 60) }) : null,
  ].filter(Boolean);

  return renderPlayerCard(
    (text) => {
      const words = text(review);
      return (
        <StoryLayout address={`${new URL(siteOrigin()).host}/u/${truncate(author.handle, 24)}`}>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <Muted size={34}>
              {t("story.from", { name: truncate(text(author.name) || `@${author.handle}`, 24) })}
            </Muted>
            <Title size={cover ? 92 : 130}>{text(game.title) || game.slug}</Title>
            <Muted size={34}>{formatYear(game.firstReleasedOn)}</Muted>
          </div>
          {cover ? <FramedCover src={cover} genre={game.primaryGenre} width={width} /> : null}
          <div style={{ display: "flex", flexDirection: "column", gap: 30 }}>
            {rating ? (
              <div style={{ display: "flex", alignItems: "center", gap: 30 }}>
                <Blocks rating={rating} size={84} />
                <div style={{ fontWeight: 700, fontSize: 60 }}>{`${formatBlocks(rating)}/5`}</div>
              </div>
            ) : null}
            {words ? <Quote size={38}>{truncate(words, crowded ? 170 : 220)}</Quote> : null}
            {facts.length > 0 ? <Muted size={34}>{facts.join(" · ")}</Muted> : null}
          </div>
        </StoryLayout>
      );
    },
    {},
    STORY_SIZE,
  );
}

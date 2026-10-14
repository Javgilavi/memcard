import { getYearInReview, isWrappedYear } from "@memcard/core";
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
import { loadProfile } from "../../load";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");

/** The card shown when a Wrapped is shared: the year, the numbers and the year's best covers. */
export default async function Image({
  params,
}: {
  params: Promise<{ handle: string; year: string }>;
}) {
  const { handle, year: raw } = await params;
  const year = Number(raw);
  const profile = /^\d{4}$/.test(raw) && isWrappedYear(year) ? await loadProfile(handle) : null;
  if (!profile) return cardNotFound();
  const wrapped = await getYearInReview(getDb(), profile.id, year);
  const covers = await Promise.all(
    wrapped.covers.slice(0, 4).map((game) => coverForCard(game.coverUrl, 120)),
  );
  return renderCard((text) => (
    <CardLayout>
      <div style={{ display: "flex", alignItems: "baseline", gap: 24 }}>
        <div style={{ fontFamily: "Pixelify", fontSize: 120, lineHeight: 1, color: "#cf3c22" }}>
          {String(year)}
        </div>
        <Muted size={30}>{t("wrapped.kicker")}</Muted>
      </div>
      <Title size={48}>
        {t("wrapped.title", {
          name: truncate(text(profile.name) || `@${profile.handle}`, 30),
          year,
        })}
      </Title>
      <Muted>
        {wrapped.minutes > 0
          ? t("wrapped.summary", {
              games: wrapped.games,
              finished: wrapped.finished,
              hours: Math.round(wrapped.minutes / 60),
            })
          : t("wrapped.summaryNoHours", { games: wrapped.games, finished: wrapped.finished })}
      </Muted>
      {covers.length > 0 ? (
        <div style={{ display: "flex", gap: 18 }}>
          {wrapped.covers.slice(0, 4).map((game, i) => (
            <FramedCover
              key={game.id}
              src={covers[i] ?? null}
              genre={game.primaryGenre}
              width={140}
            />
          ))}
        </div>
      ) : null}
    </CardLayout>
  ));
}

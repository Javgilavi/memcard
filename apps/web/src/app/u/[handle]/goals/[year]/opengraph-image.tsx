import { listFinishedInYear } from "@memcard/core";
import { getDb } from "@memcard/db";
import { t, tn } from "@/lib/i18n";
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
import { loadGoalYear } from "../load";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");

/** The row of slots: this many fit across the card. */
const SLOTS = 6;

/** The card shown when a goal is shared: the year, how far it is and the latest games finished. */
export default async function Image({
  params,
}: {
  params: Promise<{ handle: string; year: string }>;
}) {
  const found = await loadGoalYear(params);
  if (!found?.goal) return cardNotFound();
  const { profile, year, goal } = found;
  const games = await listFinishedInYear(getDb(), profile.id, year, SLOTS);
  const covers = await Promise.all(games.map((game) => coverForCard(game.coverUrl, 108)));
  // Free slots after them, as many as are left and fit.
  const free = Math.min(SLOTS - games.length, Math.max(0, goal.target - goal.finished));
  return renderPlayerCard(
    (text) => (
      <CardLayout>
        <div style={{ display: "flex", alignItems: "baseline", gap: 24 }}>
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
            {String(year)}
          </div>
          <Muted size={30}>{t("goals.kicker")}</Muted>
        </div>
        <Title size={48}>
          {tn("goals.title", goal.target, {
            name: truncate(text(profile.name) || `@${profile.handle}`, 30),
          })}
        </Title>
        <Muted>{t("goals.progressLong", { finished: goal.finished, target: goal.target })}</Muted>
        <div style={{ display: "flex", gap: 18 }}>
          {games.map((game, i) => (
            <FramedCover
              key={game.id}
              src={covers[i] ?? null}
              genre={game.primaryGenre}
              width={120}
            />
          ))}
          {Array.from({ length: free }, (_, i) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: identical empty slots
              key={i}
              style={{
                display: "flex",
                width: 132,
                height: 172,
                border: "4px dashed #c9bfae",
                borderRadius: 6,
              }}
            />
          ))}
        </div>
      </CardLayout>
    ),
    // It changes with every game finished, so it isn't kept for a day like the others.
    { "Cache-Control": "public, max-age=60, s-maxage=600" },
  );
}

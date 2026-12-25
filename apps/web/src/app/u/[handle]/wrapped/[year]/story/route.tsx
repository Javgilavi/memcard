import { formatBlocks, getYearInReview, isWrappedYear } from "@memcard/core";
import { getDb } from "@memcard/db";
import { t } from "@/lib/i18n";
import {
  Blocks,
  type CardText,
  cardNotFound,
  coverForCard,
  FramedCover,
  Muted,
  renderPlayerCard,
  SIGNAL,
  STORY_SIZE,
  Stat,
  StoryLayout,
  Title,
  truncate,
} from "@/lib/share-card";
import { siteOrigin } from "@/lib/site";
import { hoursOf, yearGames } from "@/lib/wrapped";
import { loadProfile } from "../../../load";

/** Five in a row fill the width. */
const COVER = 160;

/** A year in games as a tall picture, to post as a story. The Wrapped page's StoryButton asks for it. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ handle: string; year: string }> },
) {
  const { handle, year: raw } = await params;
  const year = Number(raw);
  const profile = /^\d{4}$/.test(raw) && isWrappedYear(year) ? await loadProfile(handle) : null;
  if (!profile) return cardNotFound();
  const wrapped = await getYearInReview(getDb(), profile.id, year);
  if (wrapped.saves === 0) return cardNotFound();

  // Only games with art: a blank frame on a shared picture looks broken.
  const games = yearGames(wrapped).filter((game) => game.coverUrl);
  const best = games.find((game) => game.id === wrapped.favourite?.id) ?? games[0];
  const others = games.filter((game) => game.id !== best?.id);
  // Whole rows, and a bigger cover for the best game when there are few others.
  const shown = others.slice(0, others.length >= 10 ? 10 : 5);
  const bestWidth = shown.length > 5 ? 270 : shown.length > 0 ? 360 : 480;
  const [bestArt, ...art] = await Promise.all([
    coverForCard(best?.coverUrl ?? null, bestWidth),
    ...shown.map((game) => coverForCard(game.coverUrl, COVER)),
  ]);

  const rating = best?.id === wrapped.favourite?.id ? wrapped.favourite?.rating : undefined;
  const { mostPlayed, topGenre, topPlatform } = wrapped;
  const facts = (text: CardText) =>
    [
      mostPlayed
        ? {
            label: t("wrapped.mostPlayed"),
            value: `${truncate(text(mostPlayed.title), 26)} · ${t("wrapped.storyHours", { hours: Math.round(mostPlayed.minutes / 60) })}`,
          }
        : null,
      topGenre ? { label: t("wrapped.topGenre"), value: topGenre.name } : null,
      topPlatform ? { label: t("wrapped.topPlatform"), value: topPlatform.name } : null,
    ].flatMap((fact) => fact ?? []);

  return renderPlayerCard(
    (text) => (
      <StoryLayout address={`${new URL(siteOrigin()).host}/u/${truncate(profile.handle, 24)}`}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Muted size={34}>{t("wrapped.kicker")}</Muted>
          <div
            style={{
              fontWeight: 700,
              fontSize: 270,
              lineHeight: 0.95,
              letterSpacing: -12,
              color: SIGNAL,
            }}
          >
            {String(year)}
          </div>
          <Title size={60}>
            {t("wrapped.storyTitle", {
              name: truncate(text(profile.name) || `@${profile.handle}`, 24),
            })}
          </Title>
        </div>

        <div style={{ display: "flex", gap: 18 }}>
          <Stat value={String(wrapped.games)} label={t("wrapped.games")} />
          <Stat value={String(wrapped.finished)} label={t("wrapped.finished")} />
          {wrapped.minutes > 0 ? (
            <Stat value={String(Math.round(hoursOf(wrapped.minutes)))} label={t("wrapped.hours")} />
          ) : null}
        </div>

        {best && bestArt ? (
          <div style={{ display: "flex", alignItems: "center", gap: 44 }}>
            <FramedCover src={bestArt} genre={best.primaryGenre} width={bestWidth} />
            <div
              style={{ display: "flex", flexDirection: "column", gap: 22, flex: 1, minWidth: 0 }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ fontWeight: 700, fontSize: 30, color: SIGNAL }}>
                  {rating ? t("wrapped.favourite") : t("wrapped.storyAmong")}
                </div>
                <Title size={58}>{text(best.title) || best.title}</Title>
                {rating ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
                    <Blocks rating={rating} size={40} />
                    <Muted size={34}>{`${formatBlocks(rating)}/5`}</Muted>
                  </div>
                ) : null}
              </div>
              {facts(text).map((fact) => (
                <div key={fact.label} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <Muted size={26}>{fact.label}</Muted>
                  <div style={{ fontWeight: 700, fontSize: 32 }}>{fact.value}</div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {shown.length > 0 ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 15 }}>
            {shown.map((game, i) => (
              <FramedCover
                key={game.id}
                src={art[i] ?? null}
                genre={game.primaryGenre}
                width={COVER}
              />
            ))}
          </div>
        ) : null}
      </StoryLayout>
    ),
    {},
    STORY_SIZE,
  );
}

import { getMonthInReview, isPlayMonth } from "@memcard/core";
import { genreStyle } from "@memcard/core/genres";
import { getDb } from "@memcard/db";
import { INK, LINE, MUTED, PAPER, SURFACE } from "@/lib/card-colors";
import { formatMonth } from "@/lib/format";
import { t } from "@/lib/i18n";
import { calendarOf, monthName } from "@/lib/months";
import {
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

/** What's between the picture's margins, and between two days. */
const WIDTH = 920;
const GAP = 10;
const BORDER = 5;

/**
 * A month in games as a tall picture, to post as a story: its calendar, with the game of each day.
 * The month page's StoryButton asks for it.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ handle: string; month: string }> },
) {
  const { handle, month } = await params;
  const profile = isPlayMonth(month) ? await loadProfile(handle) : null;
  if (!profile) return cardNotFound();
  const review = await getMonthInReview(getDb(), profile.id, month);
  if (review.saves === 0) return cardNotFound();

  const { before, days } = calendarOf(month);
  const weeks = Math.ceil((before + days.length) / 7);
  // Six weeks are taller than the picture has room for: narrower days, with more between them.
  const cell = weeks > 5 ? 112 : Math.floor((WIDTH - 6 * GAP) / 7);
  const height = Math.round((cell * 4) / 3);
  const played = new Map(review.days.map((one) => [one.day, one]));
  // Most months are a few games over many days: each cover is read once.
  const covers = new Map(
    await Promise.all(
      [...new Map(review.days.map(({ game }) => [game.id, game])).values()].map(
        async (game) => [game.id, await coverForCard(game.coverUrl, cell)] as const,
      ),
    ),
  );
  // Without a single date there's no calendar: the games themselves.
  const wall = review.days.length
    ? []
    : (
        await Promise.all(
          yearGames(review)
            .filter((game) => game.coverUrl)
            .slice(0, 9)
            .map(async (game) => ({ game, src: await coverForCard(game.coverUrl, 250) })),
        )
      ).filter(({ src }) => src);

  return renderPlayerCard(
    (text) => (
      <StoryLayout address={`${new URL(siteOrigin()).host}/u/${truncate(profile.handle, 24)}`}>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <Muted size={34}>
            {t("month.title", {
              name: truncate(text(profile.name) || `@${profile.handle}`, 20),
              month: formatMonth(month),
            })}
          </Muted>
          <div
            style={{
              fontFamily: "Pixelify",
              fontSize: 150,
              lineHeight: 0.95,
              color: SIGNAL,
            }}
          >
            {monthName(month)}
          </div>
        </div>

        {wall.length > 0 ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 30 }}>
            {wall.map(({ game, src }) => (
              <FramedCover key={game.id} src={src} genre={game.primaryGenre} width={250} />
            ))}
          </div>
        ) : review.days.length > 0 ? (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              width: WIDTH,
              rowGap: GAP,
              columnGap: Math.floor((WIDTH - 7 * cell) / 6),
            }}
          >
            {Array.from({ length: before }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: always the same empty places
              <div key={i} style={{ width: cell, height }} />
            ))}
            {days.map((day, i) => {
              const one = played.get(day);
              const src = one ? covers.get(one.game.id) : null;
              return (
                <div
                  key={day}
                  style={{
                    display: "flex",
                    position: "relative",
                    width: cell,
                    height,
                    background: one ? genreStyle(one.game.primaryGenre).frame : SURFACE,
                    border: one ? "none" : `2px solid ${LINE}`,
                    padding: one ? BORDER : 0,
                  }}
                >
                  {src ? (
                    // biome-ignore lint/performance/noImgElement: rendered to a PNG by next/og, not the browser
                    <img
                      src={src}
                      width={cell - 2 * BORDER}
                      height={height - 2 * BORDER}
                      style={{ objectFit: "cover" }}
                      alt=""
                    />
                  ) : null}
                  <div
                    style={{
                      display: "flex",
                      position: "absolute",
                      top: 0,
                      left: 0,
                      padding: "2px 8px",
                      fontSize: 24,
                      fontWeight: one ? 700 : 400,
                      color: one ? INK : MUTED,
                      background: one ? PAPER : "transparent",
                    }}
                  >
                    {String(i + 1)}
                  </div>
                  {one?.finished ? (
                    <div
                      style={{
                        display: "flex",
                        position: "absolute",
                        right: 0,
                        bottom: 0,
                        padding: 6,
                        background: SIGNAL,
                      }}
                    >
                      {/* biome-ignore lint/a11y/noSvgWithoutTitle: part of a picture */}
                      <svg width="28" height="28" viewBox="0 0 12 12">
                        <path
                          d="M2.5 6.5l2.5 2.5 4.5-6"
                          fill="none"
                          stroke={PAPER}
                          strokeWidth="2"
                        />
                      </svg>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <Title size={92}>{text(yearGames(review)[0]?.title ?? "")}</Title>
        )}

        <div style={{ display: "flex", gap: 18 }}>
          <Stat value={String(review.games)} label={t("wrapped.games")} />
          <Stat value={String(review.finished)} label={t("wrapped.finished")} />
          {review.minutes > 0 ? (
            <Stat value={String(Math.round(hoursOf(review.minutes)))} label={t("wrapped.hours")} />
          ) : null}
        </div>
      </StoryLayout>
    ),
    {},
    STORY_SIZE,
  );
}

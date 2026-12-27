import "server-only";
import { getShowcase, utcDay } from "@memcard/core";
import { getDb } from "@memcard/db";
import { loadProfile } from "@/app/u/[handle]/load";
import { DARK, LIGHT } from "./card-colors";
import { t, tn } from "./i18n";
import {
  Blocks,
  Brand,
  cardNotFound,
  coverForCard,
  FramedCover,
  renderCard,
  truncate,
} from "./share-card";
import { SHOWCASE } from "./showcase";

const COVER = 112;

/**
 * Other sites ask for it every time someone opens the page it's on, so the CDN keeps each for half
 * a day and answers with the old one while the next is drawn. What a player logs doesn't clear it:
 * only what makes every copy go does (an account that's gone, a name that moderators hid).
 */
const CACHE = {
  "Cache-Control": "public, max-age=3600, s-maxage=43200, stale-while-revalidate=604800",
  "Vercel-Cache-Tag": "showcases",
};

/** Answers with a player's picture for other sites (lib/showcase.ts). */
export async function showcaseCard(handle: string, theme: "light" | "dark") {
  const profile = await loadProfile(handle);
  if (!profile) return cardNotFound();
  const year = Number(utcDay().slice(0, 4));
  const { games, finishedThisYear, latest } = await getShowcase(getDb(), profile.id, year);
  const covers = (
    await Promise.all(
      latest.map(async (game) => ({ game, src: await coverForCard(game.coverUrl, COVER) })),
    )
  ).filter(({ src }) => src);
  const colors = theme === "dark" ? DARK : LIGHT;

  return renderCard(
    (text) => {
      const name = truncate(text(profile.name) || `@${profile.handle}`, 34);
      return (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            justifyContent: "space-between",
            gap: 32,
            padding: "24px 28px 20px",
            fontFamily: "Inter",
            color: colors.ink,
            background: colors.paper,
            border: `2px solid ${colors.line}`,
            borderBottom: `8px solid ${colors.signal}`,
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              flex: 1,
              minWidth: 0,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div
                style={{
                  display: "flex",
                  fontFamily: "Pixelify",
                  fontSize: name.length > 18 ? 34 : 46,
                  lineHeight: 1.05,
                  // One very long word must wrap instead of running under the covers.
                  wordBreak: "break-word",
                }}
              >
                {name}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 25 }}>
                <div style={{ display: "flex", color: colors.muted }}>
                  {games > 0 ? tn("showcase.games", games) : t("showcase.fresh")}
                </div>
                {finishedThisYear > 0 ? (
                  <div style={{ display: "flex", color: colors.muted }}>
                    {t("showcase.finished", { count: finishedThisYear, year })}
                  </div>
                ) : null}
              </div>
            </div>
            <Brand
              line={`@${profile.handle}`}
              // The longest handle has twenty letters.
              scale={profile.handle.length > 14 ? 0.66 : 0.8}
              colors={colors}
            />
          </div>
          <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
            {covers.map(({ game, src }) => (
              <div
                key={game.id}
                style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}
              >
                <FramedCover src={src} genre={game.primaryGenre} width={COVER} />
                {/* As tall without a rating, so the covers stay in line. */}
                <div style={{ display: "flex", height: 18 }}>
                  {game.rating ? <Blocks rating={game.rating} size={18} colors={colors} /> : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    },
    CACHE,
    { width: SHOWCASE.width * 2, height: SHOWCASE.height * 2 },
  );
}

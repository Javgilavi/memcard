import "server-only";
import { readFile } from "node:fs/promises";
import { join, normalize, sep } from "node:path";
import { genreStyle } from "@memcard/core/genres";
import { ImageResponse } from "next/og";
import type { ReactElement, ReactNode } from "react";
import sharp from "sharp";
import { t } from "./i18n";
import { truncate } from "./text";

export { truncate };

/**
 * The picture that appears when a memcard link is shared (WhatsApp, Discord,
 * X…): the brand's paper, the game's cover in its genre frame, the title in
 * the pixel face and the rating as blocks. Rendered on demand by the
 * opengraph-image routes and cached by the CDN.
 */
export const CARD_SIZE = { width: 1200, height: 630 };

const PAPER = "#f4efe6";
const SURFACE = "#fffbf4";
const INK = "#1b1a17";
const MUTED = "#6b665d";
const LINE = "#ddd5c7";
const SIGNAL = "#cf3c22";

// Fonts ship with the app (assets/fonts, OFL licensed), so cards never wait on a font host.
const fontsDir = join(process.cwd(), "assets/fonts");
let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 600 | 700 }[]> | undefined;
function loadFonts() {
  fonts ??= Promise.all([
    readFile(join(fontsDir, "PixelifySans-SemiBold.ttf")).then((data) => ({
      name: "Pixelify",
      data,
      weight: 600 as const,
    })),
    readFile(join(fontsDir, "Inter-Regular.ttf")).then((data) => ({
      name: "Inter",
      data,
      weight: 400 as const,
    })),
    readFile(join(fontsDir, "Inter-Bold.ttf")).then((data) => ({
      name: "Inter",
      data,
      weight: 700 as const,
    })),
  ]);
  return fonts;
}

// Same hosts the image optimiser accepts (next.config.ts): catalogue art only.
const COVER_HOSTS = new Set([
  "shared.akamai.steamstatic.com",
  "cdn.akamai.steamstatic.com",
  "images.igdb.com",
]);
const publicDir = join(process.cwd(), "public");

async function coverBytes(url: string): Promise<Buffer | null> {
  if (url.startsWith("/")) {
    const path = normalize(join(publicDir, url));
    if (!path.startsWith(publicDir + sep)) return null;
    return readFile(path).catch(() => null);
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || !COVER_HOSTS.has(parsed.hostname)) return null;
  const response = await fetch(parsed, { signal: AbortSignal.timeout(4000) }).catch(() => null);
  return response?.ok ? Buffer.from(await response.arrayBuffer()) : null;
}

/**
 * A cover as a PNG data URL at card size (the card renderer reads PNG and
 * JPEG, not the WebP the catalogue stores). Null when there's no usable art.
 */
export async function coverForCard(url: string | null, width: number): Promise<string | null> {
  if (!url) return null;
  try {
    const bytes = await coverBytes(url);
    if (!bytes) return null;
    const png = await sharp(bytes)
      .resize({ width, height: Math.round((width * 4) / 3), fit: "cover" })
      .png()
      .toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch {
    return null;
  }
}

/** The game's cover in its genre-coloured frame; a plain frame when there's no art. */
export function FramedCover({
  src,
  genre,
  width,
}: {
  src: string | null;
  genre: string | null;
  width: number;
}) {
  const height = Math.round((width * 4) / 3);
  const border = Math.max(6, Math.round(width / 28));
  return (
    <div
      style={{
        display: "flex",
        padding: border,
        // An empty slot gets a soft outline rather than a heavy frame.
        background: src || genre ? genreStyle(genre).frame : LINE,
        borderRadius: 6,
        flexShrink: 0,
        // Keep the frame hugging the cover instead of stretching to the card's height.
        alignSelf: "center",
      }}
    >
      {src ? (
        // biome-ignore lint/performance/noImgElement: rendered to a PNG by next/og, not the browser
        <img src={src} width={width} height={height} style={{ borderRadius: 2 }} alt="" />
      ) : (
        <div style={{ width, height, background: SURFACE, display: "flex" }} />
      )}
    </div>
  );
}

/** Five rating blocks, filled to `rating` half-blocks (1–10); empty when null. */
export function Blocks({ rating, size = 34 }: { rating: number | null; size?: number }) {
  const halves = rating ?? 0;
  return (
    <div style={{ display: "flex", gap: Math.round(size / 4) }}>
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.min(Math.max(halves - i * 2, 0), 2);
        return (
          <div
            key={i}
            style={{
              display: "flex",
              width: size,
              height: size,
              border: `${Math.max(2, Math.round(size / 9))}px solid ${SIGNAL}`,
              background: fill === 2 ? SIGNAL : SURFACE,
            }}
          >
            {fill === 1 ? (
              <div style={{ width: "50%", height: "100%", background: SIGNAL }} />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function Mark({ height }: { height: number }) {
  return (
    <svg viewBox="0 0 100 112" width={(height * 100) / 112} height={height} aria-hidden="true">
      <path
        d="M8 0 H74 L100 26 V104 a8 8 0 0 1 -8 8 H8 a8 8 0 0 1 -8 -8 V8 a8 8 0 0 1 8 -8 Z"
        fill={SIGNAL}
      />
      <rect x="14" y="16" width="50" height="22" rx="3" fill={PAPER} />
      <rect x="14" y="80" width="12" height="16" fill={PAPER} />
      <rect x="30" y="80" width="12" height="16" fill={PAPER} />
      <rect x="46" y="80" width="12" height="16" fill={PAPER} />
      <rect x="62" y="80" width="12" height="16" fill={PAPER} />
      <rect x="78" y="80" width="6" height="16" fill={PAPER} />
    </svg>
  );
}

/** The brand line along the bottom of every card. */
function Brand() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
      <Mark height={40} />
      <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: -1.5, color: INK }}>memcard</div>
      <div style={{ fontSize: 24, color: MUTED, marginLeft: 6 }}>{t("brand.tagline")}</div>
    </div>
  );
}

export function Title({ children, size = 64 }: { children: string; size?: number }) {
  // Long titles step down so they stay within three lines.
  const fontSize = children.length > 48 ? size * 0.7 : children.length > 28 ? size * 0.85 : size;
  return (
    <div style={{ fontFamily: "Pixelify", fontSize, lineHeight: 1.05, color: INK }}>
      {truncate(children, 80)}
    </div>
  );
}

export function Muted({ children, size = 28 }: { children: ReactNode; size?: number }) {
  return <div style={{ display: "flex", fontSize: size, color: MUTED }}>{children}</div>;
}

/** Cover on the left, text on the right, brand at the bottom. */
export function CardLayout({ aside, children }: { aside?: ReactNode; children: ReactNode }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        background: PAPER,
        padding: 56,
        gap: 56,
        fontFamily: "Inter",
        color: INK,
        borderBottom: `14px solid ${SIGNAL}`,
      }}
    >
      {aside}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          flex: 1,
          minWidth: 0,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>{children}</div>
        <Brand />
      </div>
    </div>
  );
}

/** A quoted excerpt in a paper box. */
export function Quote({ children }: { children: string }) {
  return (
    <div
      style={{
        display: "flex",
        fontSize: 28,
        lineHeight: 1.4,
        background: SURFACE,
        border: `2px solid ${LINE}`,
        padding: "18px 22px",
        color: INK,
      }}
    >
      “{children}”
    </div>
  );
}

/** Renders a card as a PNG, cached for a day by the CDN. */
export async function renderCard(element: ReactElement) {
  return new ImageResponse(element, {
    ...CARD_SIZE,
    fonts: await loadFonts(),
    headers: {
      "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
}

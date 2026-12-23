import { existsSync } from "node:fs";
import type { NextConfig } from "next";

// One .env at the repo root serves every app.
const rootEnv = new URL("../../.env", import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

/** Better Auth's session cookies, plain and with the `__Secure-` prefix it uses over HTTPS. */
const SESSION_COOKIES = ["session_token", "session_data"].flatMap((name) => [
  `better-auth.${name}`,
  `__Secure-better-auth.${name}`,
]);

/**
 * What pages may load. Scripts and styles may be inline because Next writes both into its pages,
 * and a per-request nonce would rule out the shared copies of game pages at the CDN. Everything
 * else is closed: no other site's scripts, no plugins, no framing, no calls to other sites.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  // Pictures come from game stores and from Google, Discord and Steam profiles.
  "img-src 'self' data: blob: https:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  transpilePackages: [
    "@memcard/core",
    "@memcard/db",
    "@memcard/catalogue",
    "@memcard/integrations",
  ],
  poweredByHeader: false,
  // Share cards (lib/share-card.tsx) read these from disk at request time; serverless
  // bundles only contain files that are listed or imported.
  outputFileTracingIncludes: {
    "/games/[slug]/opengraph-image": ["./assets/fonts/*.ttf", "./public/covers/**"],
    "/saves/[id]/opengraph-image": ["./assets/fonts/*.ttf", "./public/covers/**"],
    "/u/[handle]/opengraph-image": ["./assets/fonts/*.ttf", "./public/covers/**"],
    "/u/[handle]/wrapped/[year]/opengraph-image": ["./assets/fonts/*.ttf", "./public/covers/**"],
  },
  async rewrites() {
    // Sitemap parts live at the site root (/sitemap-1.xml): a sitemap may only list addresses
    // under its own folder, and every page is under the root.
    return [
      { source: "/sitemap-:part(\\d+).xml", destination: "/sitemaps/:part" },
      // Light versions of game pages for AI assistants and other programs (lib/agent-views.ts).
      { source: "/games/:slug.md", destination: "/games/:slug/md" },
      { source: "/games/:slug.json", destination: "/games/:slug/json" },
    ];
  },
  async headers() {
    return [
      {
        // First, so the rules below can say otherwise.
        source: "/:path*",
        headers: [
          // `next dev` needs eval and a websocket, so only builds get it.
          ...(process.env.NODE_ENV === "production"
            ? [{ key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY }]
            : []),
          // Browsers ignore it over plain http, so local builds are unaffected.
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        // The address carries the reset token: keep it out of every request's Referer,
        // including the page's own scripts and fonts (a meta tag comes too late for those).
        source: "/reset-password",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        source: "/confirm-email/:token",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        // Signed-out game pages are kept at Vercel's CDN for an hour, then served once more
        // while they're rebuilt in the background, for up to a day. Only requests without a
        // session cookie: proxy.ts rewrites exactly those to their own cache address. The
        // header only talks to Vercel's CDN; browsers still get Next's own no-store.
        source: "/games/:slug",
        missing: SESSION_COOKIES.map((key) => ({ type: "cookie" as const, key })),
        headers: [
          {
            key: "Vercel-CDN-Cache-Control",
            value: "max-age=3600, stale-while-revalidate=86400",
          },
          // To clear a copy at once (lib/game-page-cache.ts). ":slug" ends in .md or .json for
          // the light versions.
          { key: "Vercel-Cache-Tag", value: "game-pages,game-:slug" },
        ],
      },
      {
        // Browsers check the service worker for updates; never let a cache answer for it.
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
  },
  images: {
    // Covers are resized per card size and served as WebP; remote art
    // comes from the providers the catalogue imports from.
    // WebP only: AVIF is ~5x slower to encode and the sources are WebP already.
    formats: ["image/webp"],
    imageSizes: [56, 112, 160, 240, 320, 480],
    remotePatterns: [
      { protocol: "https", hostname: "shared.akamai.steamstatic.com" },
      { protocol: "https", hostname: "cdn.akamai.steamstatic.com" },
      { protocol: "https", hostname: "images.igdb.com" },
    ],
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },
  experimental: {
    // Avatar uploads are capped at 4 MB in lib/media.ts; this leaves room for form overhead.
    serverActions: { bodySizeLimit: "5mb" },
  },
};

export default nextConfig;

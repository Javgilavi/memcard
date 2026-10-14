import { existsSync } from "node:fs";
import type { NextConfig } from "next";

// One .env at the repo root serves every app.
const rootEnv = new URL("../../.env", import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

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
    return [{ source: "/sitemap-:part(\\d+).xml", destination: "/sitemaps/:part" }];
  },
  async headers() {
    return [
      {
        // The address carries the reset token: keep it out of every request's Referer,
        // including the page's own scripts and fonts (a meta tag comes too late for those).
        source: "/reset-password",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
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

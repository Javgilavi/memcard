import { existsSync } from "node:fs";
import type { NextConfig } from "next";

// One .env at the repo root serves every app.
const rootEnv = new URL("../../.env", import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

/** Nobody signed in: none of Better Auth's session cookies, plain or with its `__Secure-` prefix. */
const NO_SESSION = ["session_token", "session_data"].flatMap((name) => [
  { type: "cookie" as const, key: `better-auth.${name}` },
  { type: "cookie" as const, key: `__Secure-better-auth.${name}` },
]);

const HOUR = 3600;
const DAY = 24 * HOUR;

/**
 * Pages that are the same for every visitor who isn't signed in. Vercel's CDN keeps a copy of
 * each, so crawlers, most of the traffic, cost no processor time (the free plan's is small) and
 * let the database rest, and people get their first page at once. A copy is used for `fresh`
 * seconds, then once more while a new one is made, for up to `stale` seconds more.
 *
 * They can be this old because nothing in them is out of date: lib/visitor-copies.ts clears them
 * by `tags` when a player adds, changes or takes back something they show. Only what changes by
 * itself waits: this week's popular games, new releases, catalogue imports.
 *
 * It takes two rules, both only for requests without a session cookie. `headers()` marks the
 * answer for the CDN (browsers still get Next's own no-store). `rewrites()` gives the copy an
 * address of its own, `?_anon=1`: the CDN files copies under the rewritten address, so someone
 * signed in, whose request isn't rewritten, can never be answered with a visitor's copy.
 */
const VISITOR_PAGES = [
  { source: "/", fresh: 6 * HOUR, stale: DAY, tags: "front-page" },
  { source: "/games", fresh: 6 * HOUR, stale: DAY, tags: "browse" },
  { source: "/games/:slug([^/.]+)", fresh: DAY, stale: DAY, tags: "game-pages,game-:slug" },
  // Nothing players wrote in these: they only change with the catalogue.
  { source: "/series/:slug([^/.]+)", fresh: DAY, stale: DAY, tags: "series" },
  { source: "/studios/:slug([^/.]+)", fresh: DAY, stale: DAY, tags: "studios" },
  { source: "/games-like/:slug([^/.]+)", fresh: DAY, stale: 7 * DAY, tags: "games-like" },
  { source: "/releases", fresh: 6 * HOUR, stale: DAY, tags: "releases" },
  { source: "/releases/:month(\\d{4}-\\d{2})", fresh: DAY, stale: DAY, tags: "releases" },
  { source: "/shelves", fresh: 6 * HOUR, stale: DAY, tags: "shelves" },
  { source: "/community", fresh: 6 * HOUR, stale: DAY, tags: "community" },
  // Discussions only: `new`, `notifications` and `moderation` are for players.
  { source: "/community/:id([0-9a-f-]{36})", fresh: 6 * HOUR, stale: DAY, tags: "community" },
  // These change with the code, and a new version of the site starts without copies.
  {
    source: "/:page(sign-in|sign-up|changelog|roadmap|guidelines|privacy|daily|install)",
    fresh: DAY,
    stale: 7 * DAY,
    tags: "fixed-pages",
  },
  { source: "/checklists", fresh: DAY, stale: 7 * DAY, tags: "fixed-pages" },
  { source: "/checklists/:id([a-z0-9-]+)", fresh: DAY, stale: 7 * DAY, tags: "fixed-pages" },
  // The calendar of past puzzles has a new one every midnight. A day's own page never changes: it
  // has no puzzle in it, and doesn't say whether it's out.
  { source: "/daily/past", fresh: HOUR, stale: HOUR, tags: "fixed-pages" },
  { source: "/daily/:day(\\d{4}-\\d{2}-\\d{2})", fresh: DAY, stale: 7 * DAY, tags: "fixed-pages" },
];

/**
 * A page load that claims to be a click on one of our links but looks like none a browser makes:
 * programs that copy the site while posing as one (lib/crawlers.ts explains how they're told
 * apart). It gets app/browser-check in place of the page, which a browser passes by itself at once.
 * Not for forms being sent (they have a content type), players who are signed in, or files.
 */
const POSING_AS_A_CLICK = {
  source: "/:path((?!api/|media/|covers/|icons/|_next/|\\.well-known/|robots\\.txt$).*)",
  has: [
    { type: "header" as const, key: "sec-fetch-mode", value: "navigate" },
    { type: "header" as const, key: "sec-fetch-site", value: "same-origin" },
  ],
  missing: [
    { type: "header" as const, key: "service-worker-navigation-preload" },
    { type: "header" as const, key: "content-type" },
    { type: "cookie" as const, key: "memcard-browser" },
    ...NO_SESSION,
  ],
};
// `next dev` has no service worker, and nobody copying it.
const production = process.env.NODE_ENV === "production";

/** Asks for Markdown and not for a web page, as AI assistants do. */
const WANTS_MARKDOWN = {
  has: [{ type: "header" as const, key: "accept", value: ".*text/markdown.*" }],
  missing: [{ type: "header" as const, key: "accept", value: ".*text/html.*" }],
};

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
    "/**/opengraph-image": ["./assets/fonts/*.ttf", "./public/covers/**/*.webp"],
    "/**/story": ["./assets/fonts/*.ttf", "./public/covers/**/*.webp"],
    "/**/card.png": ["./assets/fonts/*.ttf", "./public/covers/**/*.webp"],
    "/**/card-dark.png": ["./assets/fonts/*.ttf", "./public/covers/**/*.webp"],
  },
  async redirects() {
    const site = process.env.BETTER_AUTH_URL;
    return [
      // In production the site answers on its own address only (BETTER_AUTH_URL): the project's
      // *.vercel.app names lead there for good, keeping the path, so old links work and sign-in
      // cookies, share cards and emails all use one origin. Previews keep their own addresses.
      // Vercel starts scheduled jobs on a *.vercel.app name and doesn't follow redirects.
      ...(process.env.VERCEL_ENV === "production" && site
        ? [
            {
              source: "/:path((?!api/cron/|api/digest/|_next/static/|covers/).*)",
              has: [{ type: "host" as const, value: ".+\\.vercel\\.app" }],
              missing: [
                { type: "host" as const, value: new URL(site).hostname.replaceAll(".", "\\.") },
              ],
              destination: `${new URL(site).origin}/:path`,
              permanent: true,
            },
          ]
        : []),
      // Where programs look for a sitemap first; robots.txt names the real one.
      { source: "/sitemap.xml", destination: "/sitemap-index.xml", permanent: true },
      // Starting a discussion needs an account. The page checks too; this answers without it.
      {
        source: "/community/new",
        has: [{ type: "query", key: "game", value: "(?<game>[a-z0-9-]+)" }],
        missing: NO_SESSION,
        destination: "/sign-in?next=/community/new%3Fgame%3D:game",
        permanent: false,
      },
      {
        source: "/community/new",
        missing: [...NO_SESSION, { type: "query", key: "game" }],
        destination: "/sign-in?next=/community/new",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return {
      beforeFiles: [
        ...(production ? [{ ...POSING_AS_A_CLICK, destination: "/browser-check" }] : []),
        // Programs that ask for Markdown get the game's light version: the same for everyone and
        // far cheaper than the page.
        { source: "/games/:slug([^/.]+)", ...WANTS_MARKDOWN, destination: "/games/:slug/md" },
        ...VISITOR_PAGES.map(({ source }) => ({
          source,
          missing: NO_SESSION,
          // The same address, minus the pattern that describes its last part.
          destination: `${source.replace(/\(.*\)$/, "")}?_anon=1`,
        })),
      ],
      afterFiles: [
        // Sitemap parts live at the site root (/sitemap-1.xml): a sitemap may only list addresses
        // under its own folder, and every page is under the root.
        { source: "/sitemap-:part(\\d+).xml", destination: "/sitemaps/:part" },
        // Light versions of game pages for AI assistants and other programs (lib/agent-views.ts).
        { source: "/games/:slug.md", destination: "/games/:slug/md" },
        { source: "/games/:slug.json", destination: "/games/:slug/json" },
      ],
      fallback: [],
    };
  },
  async headers() {
    return [
      {
        // First, so the rules below can say otherwise.
        source: "/:path*",
        headers: [
          // `next dev` needs eval and a websocket, so only builds get it.
          ...(production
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
      ...[
        ...VISITOR_PAGES,
        // A game's light versions have addresses of their own already.
        {
          source: "/games/:slug([^/]+\\.(?:md|json))",
          fresh: DAY,
          stale: DAY,
          tags: "game-pages,game-:slug",
        },
      ].map(({ source, fresh, stale, tags }) => ({
        source,
        missing: NO_SESSION,
        headers: [
          {
            key: "Vercel-CDN-Cache-Control",
            value: `max-age=${fresh}, stale-while-revalidate=${stale}`,
          },
          { key: "Vercel-Cache-Tag", value: tags },
        ],
      })),
      // Browsers never keep the check as if it were the page. After the rules above, so it wins.
      ...(production
        ? [
            {
              ...POSING_AS_A_CLICK,
              headers: [
                { key: "Cache-Control", value: "no-store" },
                { key: "Vercel-CDN-Cache-Control", value: `max-age=${DAY}` },
              ],
            },
          ]
        : []),
      {
        // Every crawler starts here, again and again. It changes with the code only.
        source: "/robots.txt",
        headers: [{ key: "Vercel-CDN-Cache-Control", value: `max-age=${DAY}` }],
      },
      {
        // The curated covers rarely change: browsers keep them a week, and may show the old one
        // for a month more while they fetch the new one.
        source: "/covers/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" },
        ],
      },
      {
        // Browsers check the service worker for updates; never let a cache answer for it.
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
  },
  // No image resizing by the host, for our pages or anyone who writes the address by hand. Covers
  // come in sizes that already exist (lib/cover-image.ts); next/image isn't used.
  images: { unoptimized: true, remotePatterns: [], localPatterns: [] },
  experimental: {
    // Avatar uploads are capped at 4 MB in lib/media.ts; this leaves room for form overhead.
    serverActions: { bodySizeLimit: "5mb" },
  },
};

export default nextConfig;

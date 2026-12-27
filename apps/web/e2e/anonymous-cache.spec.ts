import { expect, test } from "@playwright/test";
import nextConfig from "../next.config";
import { signUp } from "./helpers";

// Signed-out visitors share copies of these pages at Vercel's CDN; signed-in players never get one
// (VISITOR_PAGES in next.config.ts, cleared by lib/visitor-copies.ts).
const SHARED = {
  "/": "front-page",
  "/games": "browse",
  "/games?sort=title": "browse",
  "/games/hades": "game-pages,game-hades",
  "/releases": "releases",
  "/releases/2020-09": "releases",
  "/series/dark-souls": "series",
  "/studios/fromsoftware": "studios",
  "/games-like/hades": "games-like",
  "/shelves": "shelves",
  "/community": "community",
  "/sign-in": "fixed-pages",
  "/sign-up": "fixed-pages",
  "/changelog": "fixed-pages",
  "/roadmap": "fixed-pages",
  "/guidelines": "fixed-pages",
  "/privacy": "fixed-pages",
  "/checklists": "fixed-pages",
  "/checklists/100-games": "fixed-pages",
  "/daily": "fixed-pages",
  "/daily/past": "fixed-pages",
  "/daily/2026-12-01": "fixed-pages",
  "/install": "fixed-pages",
};

test("visitors share copies of public pages, and players never get one", async ({
  page,
  request,
}) => {
  for (const [path, tags] of Object.entries(SHARED)) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    const headers = response.headers();
    expect(headers["vercel-cdn-cache-control"], path).toMatch(
      /^max-age=\d+, stale-while-revalidate=\d+$/,
    );
    expect(headers["vercel-cache-tag"], path).toBe(tags);
    // Only Vercel's CDN keeps it, not browsers or anything in between.
    expect(headers["cache-control"], path).toContain("no-store");
    // And it's the signed-out page: no player's diary in the menu.
    expect(await response.text(), path).not.toMatch(/href="\/u\/[^"/]+\/diary"/);
  }

  const handle = await signUp(page, "cdn");
  for (const path of Object.keys(SHARED)) {
    const headers = (await page.request.get(path)).headers();
    expect(headers["vercel-cdn-cache-control"], path).toBeUndefined();
    expect(headers["vercel-cache-tag"], path).toBeUndefined();
  }
  expect(await (await page.request.get("/games/hades")).text()).toContain(`/u/${handle}/diary`);
});

test("pages that can be personal, and ones nobody shares, are never marked for the CDN", async ({
  request,
}) => {
  for (const path of ["/search", "/people", "/settings", "/feed", "/community/new"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.headers()["vercel-cdn-cache-control"], path).toBeUndefined();
  }
});

test("the page of the daily puzzle outlasts the puzzle, which is kept until its day ends", async ({
  request,
}) => {
  const puzzle = await request.get("/api/v1/daily");
  expect((await puzzle.json()).answer).toBeNull();
  const kept = Number(puzzle.headers()["vercel-cdn-cache-control"]?.replace("max-age=", ""));
  const left = 86_400 - (Math.floor(Date.now() / 1000) % 86_400);
  expect(kept).toBeGreaterThan(0);
  expect(kept).toBeLessThanOrEqual(left + 60);
  // The page of a day is made before it, on it or after: it looks the same.
  for (const path of ["/daily", "/daily/2026-12-01", "/daily/2040-01-01"]) {
    const page = await (await request.get(path)).text();
    expect(page, path).toContain("Getting the puzzle");
    expect(page, path).not.toMatch(/attempts used|isn't out yet/);
  }
  const over = await request.get("/api/v1/daily/2026-12-01");
  expect(over.headers()["vercel-cdn-cache-control"]).toMatch(/^max-age=\d{7}$/);
  const toCome = await request.get("/api/v1/daily/2040-01-01");
  expect(toCome.status()).toBe(404);
  expect(toCome.headers()["vercel-cdn-cache-control"]).toBeUndefined();
});

test("every copy is filed under an address only visitors get", async () => {
  const headers = (await nextConfig.headers?.()) ?? [];
  const rewrites = await nextConfig.rewrites?.();
  const first = rewrites && !Array.isArray(rewrites) ? (rewrites.beforeFiles ?? []) : [];
  const marked = headers.filter((rule) =>
    rule.headers.some((header) => header.key === "Vercel-CDN-Cache-Control"),
  );
  expect(marked.length).toBeGreaterThan(5);
  for (const rule of marked) {
    // The one file that's the same whoever asks.
    if (rule.source === "/robots.txt") continue;
    // Never for someone with a session cookie, under either of its names.
    expect(rule.missing?.map((cookie) => "key" in cookie && cookie.key)).toEqual(
      expect.arrayContaining(["better-auth.session_token", "__Secure-better-auth.session_token"]),
    );
    // A game's light versions are the same for everyone and have their own address already.
    if (rule.source.includes("md|json")) continue;
    // The CDN would otherwise hand a visitor's copy to a player asking for the same address.
    const own = first.find(
      (rewrite) => rewrite.source === rule.source && rewrite.destination.endsWith("?_anon=1"),
    );
    expect(own?.missing, rule.source).toEqual(rule.missing);
  }
});

test("a game's light versions are cleared together with its page", async ({ request }) => {
  for (const type of ["md", "json"])
    expect((await request.get(`/games/hades.${type}`)).headers()["vercel-cache-tag"]).toBe(
      `game-pages,game-hades.${type}`,
    );
});

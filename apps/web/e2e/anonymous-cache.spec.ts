import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

// Signed-out game pages are shared at Vercel's CDN (next.config.ts + proxy.ts); signed-in ones never are.
test("signed-out game pages may be cached at the CDN, signed-in ones stay personal", async ({
  page,
  request,
}) => {
  const anonymous = await request.get("/games/hades");
  expect(anonymous.status()).toBe(200);
  expect(anonymous.headers()["vercel-cdn-cache-control"]).toBe(
    "max-age=3600, stale-while-revalidate=86400",
  );
  // What clears the copy when a review on it goes (lib/game-page-cache.ts).
  expect(anonymous.headers()["vercel-cache-tag"]).toBe("game-pages,game-hades");
  for (const type of ["md", "json"])
    expect((await request.get(`/games/hades.${type}`)).headers()["vercel-cache-tag"]).toBe(
      `game-pages,game-hades.${type}`,
    );
  const html = await anonymous.text();
  expect(html).toContain("Hades");
  // The shared copy is the signed-out page: no player's name or diary link in it.
  expect(html).not.toMatch(/href="\/u\/[^"/]+\/diary"/);

  // Other pages, and any write, are never marked for the CDN.
  expect((await request.get("/games")).headers()["vercel-cdn-cache-control"]).toBeUndefined();
  expect(
    (await request.get("/games/hades/opengraph-image")).headers()["vercel-cdn-cache-control"],
  ).toBeUndefined();

  const handle = await signUp(page, "cdn");
  const signedIn = await page.request.get("/games/hades");
  expect(signedIn.status()).toBe(200);
  expect(signedIn.headers()["vercel-cdn-cache-control"]).toBeUndefined();
  expect(signedIn.headers()["vercel-cache-tag"]).toBeUndefined();
  expect(await signedIn.text()).toContain(`/u/${handle}/diary`);
});

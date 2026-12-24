import { expect, test } from "@playwright/test";
import { coverSources } from "../src/lib/cover-image";

/**
 * What one visit costs the host. The free plan counts function runs and resized pictures, and pauses
 * the site when either runs out, so a page must not ask for more than it needs.
 */
for (const path of ["/", "/games", "/games/hades", "/community"]) {
  test(`${path} asks the server for one page, not for every link on it`, async ({ page }) => {
    const prefetches: string[] = [];
    const resized: string[] = [];
    page.on("request", (request) => {
      if (request.headers()["next-router-prefetch"]) prefetches.push(request.url());
      if (request.url().includes("/_next/image")) resized.push(request.url());
    });
    await page.goto(path, { waitUntil: "load" });
    // Bring every link into view: that's when Next's own link would fetch its page.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 500) {
        window.scrollTo(0, y);
        await new Promise((done) => setTimeout(done, 50));
      }
    });
    await page.waitForTimeout(500);
    expect(prefetches).toEqual([]);
    expect(resized).toEqual([]);
  });
}

test("a link prepares its page once someone is about to use it", async ({ page }) => {
  await page.goto("/games", { waitUntil: "load" });
  const link = page.locator('main a[href^="/games/"]').first();
  const href = await link.getAttribute("href");
  const prepared = page.waitForRequest(
    (request) =>
      Boolean(request.headers()["next-router-prefetch"]) &&
      new URL(request.url()).pathname === href,
  );
  await link.focus();
  await prepared;
});

test("the host resizes no pictures, whoever asks", async ({ request }) => {
  const own = await request.get("/_next/image?url=%2Fcovers%2Fhades.webp&w=640&q=75");
  expect(own.status()).toBeGreaterThanOrEqual(400);
});

test("covers come in small sizes that browsers may keep", async ({ page, request }) => {
  await page.goto("/games");
  const cover = page.locator('main img[srcset*="/covers/w320/"]').first();
  await expect(cover).toBeVisible();
  await expect
    .poll(() => cover.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBeGreaterThan(0);
  const file = await request.get("/covers/w320/hades.webp");
  expect(file.status()).toBe(200);
  expect(file.headers()["cache-control"]).toContain("max-age=604800");
});

test("covers from Steam and IGDB load from there, in sizes that exist", () => {
  const steam =
    "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1/library_capsule.jpg?t=1";
  expect(coverSources(steam)).toEqual({ src: steam });

  const igdb = "https://images.igdb.com/igdb/image/upload";
  expect(coverSources(`${igdb}/t_cover_big/co39vc.jpg`)).toEqual({
    src: `${igdb}/t_cover_big/co39vc.jpg`,
    srcSet: `${igdb}/t_cover_small/co39vc.jpg 90w, ${igdb}/t_cover_big/co39vc.jpg 264w, ${igdb}/t_cover_big_2x/co39vc.jpg 528w`,
  });
});

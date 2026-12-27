import { expect, test } from "@playwright/test";
import { coverSources } from "../src/lib/cover-image";

/**
 * What one visit costs the host. The free plan counts function runs and resized pictures, and pauses
 * the site when either runs out, so a page must not ask for more than it needs.
 */
for (const path of [
  "/",
  "/games",
  "/games/hades",
  "/games-like/hades",
  "/releases",
  "/series/dark-souls",
  "/shelves",
  "/checklists/100-games",
  "/community",
  "/daily/past",
]) {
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

// 175,000 games times one address each is what crawlers would follow, one page run at a time.
test("a page gives visitors no sign-in address or empty list of its own", async ({ request }) => {
  for (const path of ["/games/stardew-valley", "/community", "/community?game=stardew-valley"]) {
    const html = await (await request.get(path)).text();
    const addresses = [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1] ?? "");
    expect(addresses.length).toBeGreaterThan(5);
    const own = /sign-(in|up)\?|\/community\/new|\.(md|json)$|_anon/;
    expect(
      addresses.filter((address) => own.test(address)),
      path,
    ).toEqual([]);
  }
  // Nobody has discussed this game: no link to a list with nothing in it.
  const game = await (await request.get("/games/stardew-valley")).text();
  expect(game).not.toContain("/community?game=");
});

test("signing in from a page leads back to it", async ({ page }) => {
  await page.goto("/games/stardew-valley");
  await page.getByRole("link", { name: "Sign in to log this game" }).click();
  await expect(page).toHaveURL("/sign-in?next=%2Fgames%2Fstardew-valley");

  // With the keyboard, and to somewhere other than the page itself.
  await page.goto("/games/stardew-valley");
  await page.getByRole("link", { name: "Start a discussion" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/sign-in?next=%2Fcommunity%2Fnew%3Fgame%3Dstardew-valley");

  // Clicked by an assistive tool, which neither points at the link nor focuses it first.
  await page.goto("/community?game=hades&sort=popular", { waitUntil: "networkidle" });
  await page
    .getByRole("link", { name: "Start a discussion" })
    .first()
    .evaluate((link: HTMLElement) => link.click());
  await expect(page).toHaveURL("/sign-in?next=%2Fcommunity%2Fnew%3Fgame%3Dhades");
});

test("starting a discussion without an account goes to sign-in and back", async ({ request }) => {
  const plain = await request.get("/community/new", { maxRedirects: 0 });
  expect(plain.status()).toBe(307);
  expect(plain.headers().location).toMatch(/^\/sign-in\?next=(\/|%2F)community(\/|%2F)new$/);
  const game = await request.get("/community/new?game=hades", { maxRedirects: 0 });
  expect(game.status()).toBe(307);
  const next = new URL(game.headers().location ?? "", "http://localhost").searchParams.get("next");
  expect(next).toBe("/community/new?game=hades");
});

// Programs ask for these at every visit, or by habit, without reading a page first.
test("the usual addresses are answered without running a page", async ({ request }) => {
  const robots = await request.get("/robots.txt");
  expect(robots.headers()["vercel-cdn-cache-control"]).toMatch(/^max-age=\d{4,}$/);

  const sitemap = await request.get("/sitemap.xml", { maxRedirects: 0 });
  expect(sitemap.status()).toBe(308);
  expect(sitemap.headers().location).toBe("/sitemap-index.xml");

  const icon = await request.get("/favicon.ico");
  expect(icon.status()).toBe(200);
  expect(icon.headers()["content-type"]).toContain("image/");
  // The first bytes of an .ico file: an icon, with three sizes.
  expect([...(await icon.body()).subarray(0, 6)]).toEqual([0, 0, 1, 0, 3, 0]);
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

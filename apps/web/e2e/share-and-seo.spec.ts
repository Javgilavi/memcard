import { expect, type Page, test } from "@playwright/test";
import { audit, logFinished, signUp } from "./helpers";

/** The page's JSON-LD blocks, parsed. */
async function structuredData(page: Page) {
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  return blocks.map((text) => JSON.parse(text) as Record<string, unknown>);
}

/** The page's share-card address, checked to serve a 1200×630 PNG. */
async function expectShareCard(page: Page) {
  const image = await page.locator('meta[property="og:image"]').first().getAttribute("content");
  expect(image).toContain("/opengraph-image");
  const response = await page.request.get(image!);
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toBe("image/png");
  const png = await response.body();
  expect(png.readUInt32BE(16)).toBe(1200); // PNG header: width, then height
  expect(png.readUInt32BE(20)).toBe(630);
}

test("search engines get robots.txt, a sitemap index and its parts", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  const indexUrl = robots.match(/Sitemap: (\S+)/)?.[1];
  expect(indexUrl).toMatch(/\/sitemap-index\.xml$/);
  expect(robots).toContain("Disallow: /settings");
  // Bulk AI and SEO crawlers are asked to stay out; everyone else may read public pages.
  expect(robots).toMatch(/User-Agent: GPTBot[\s\S]*?Disallow: \/\n/i);
  // Share images cost several times a page to draw: crawlers skip them, link previews don't.
  expect(robots).toMatch(/User-Agent: \*[\s\S]*Disallow: \/\*opengraph-image/i);
  expect(robots).toMatch(/User-Agent: Discordbot/i);

  const index = await (await request.get(new URL(indexUrl!).pathname)).text();
  const parts = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);
  // Main pages, people and what they made first, then the games worth landing on, and lists of them.
  expect(parts).toEqual(["/sitemap-0.xml", "/sitemap-1.xml", "/sitemap-2.xml"]);

  const main = await (await request.get("/sitemap-0.xml")).text();
  expect(main).toContain("<urlset");
  expect(main).toMatch(/<loc>http[^<]+\/games<\/loc>/);
  expect(main).toContain("/daily/past</loc>");
  expect(await (await request.get("/sitemap-1.xml")).text()).toContain("/games/hades</loc>");
  const lists = await (await request.get("/sitemap-2.xml")).text();
  expect(lists).toContain("/games-like/hades</loc>");
  expect(lists).toContain("/series/dark-souls</loc>");
  // The catalogue used to take more parts: search engines learn they're gone.
  expect((await request.get("/sitemap-3.xml")).status()).toBe(404);
});

test("the home page has its own card and canonical address", async ({ page, request }) => {
  await page.goto("/");
  // The site's root, with or without the trailing slash.
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    /^https?:\/\/[^/]+\/?$/,
  );
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute("content", "memcard");
  await expectShareCard(page);
  // Unknown pages get no card, so nothing blank is cached.
  expect((await request.get("/games/no-such-game/opengraph-image")).status()).toBe(404);
});

test("game pages describe themselves to search engines and share with a card", async ({ page }) => {
  await page.goto("/games/hades");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/games\/hades$/);
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute("content", "memcard");
  const [game] = await structuredData(page);
  expect(game).toMatchObject({ "@type": "VideoGame", name: "Hades" });
  await expectShareCard(page);
});

test("a review shares with its own card and is marked up as a review", async ({
  page,
  context,
  browserName,
}) => {
  const handle = await signUp(page, "share");
  await page.goto("/games/hades");
  await logFinished(page, 4, "Every run felt different.");

  const [review] = await structuredData(page);
  expect(review).toMatchObject({
    "@type": "Review",
    reviewRating: { ratingValue: 4, bestRating: 5 },
    reviewBody: "Every run felt different.",
    itemReviewed: { name: "Hades" },
  });
  await expectShareCard(page);

  // Without a share sheet (desktop browsers), Share copies the link.
  const hasShareSheet = await page.evaluate(() => typeof navigator.share === "function");
  if (!hasShareSheet && browserName === "chromium") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByRole("button", { name: "Share" }).click();
    await expect(page.getByText("Link copied")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
  }

  await page.goto(`/u/${handle}`);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    "content",
    /1 saved, 1 reviewed/,
  );
  await expectShareCard(page);
});

test("a name with emoji and other scripts still gets a share card", async ({ page }) => {
  const handle = await signUp(page, "emoji");
  await page.goto("/settings");
  await page.getByLabel("Display name").fill("Zoë 🎮 ゲーマー");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Saved.").first()).toBeVisible();
  await page.goto(`/u/${handle}`);
  await expectShareCard(page);
});

test("a play becomes a tall picture for stories, which only its player is offered", async ({
  browser,
  page,
}) => {
  await signUp(page, "poster");
  await page.goto("/games/hades");
  await logFinished(page, 4, "Every run felt different.");
  await page.getByRole("button", { name: "Picture for stories" }).click();
  const dialog = page.getByRole("dialog", { name: "Hades, ready to post" });
  const image = dialog.getByRole("img", { name: /on Hades$/ });
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]))
    .toEqual([1080, 1920]);
  await expect(dialog.getByRole("link", { name: "Save picture" })).toHaveAttribute(
    "download",
    "memcard-hades.png",
  );
  await audit(page);
  await dialog.getByRole("button", { name: "Close" }).click();

  const visitor = await browser.newPage();
  await visitor.goto(page.url());
  await expect(visitor.getByRole("button", { name: "Share" })).toBeVisible();
  await expect(visitor.getByRole("button", { name: "Picture for stories" })).toHaveCount(0);
  await visitor.close();
  expect((await page.request.get("/saves/not-a-save/story")).status()).toBe(404);
});

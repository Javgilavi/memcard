import { expect, test } from "@playwright/test";
import { announceGame, haveGames, rateGames } from "./database";
import { audit, signUp } from "./helpers";

test("a game leads to all the ones like it, which say why and go on the wishlist with a tap", async ({
  page,
}) => {
  const handle = await signUp(page, "alike");
  await page.goto("/games/hades");
  const row = page.getByRole("region", { name: "Games like Hades" });
  const closest = await row.getByRole("listitem").getByTitle(/./).first().getAttribute("title");
  await row.getByRole("link", { name: "See all" }).click();
  await expect(page).toHaveURL(/\/games-like\/hades$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Games like Hades");

  // The same ones, in the same order, with what they share and what they're about.
  const list = page.getByRole("main").getByRole("list").first().getByRole("listitem");
  const first = list.first();
  await expect(first.getByRole("heading")).toHaveText(closest ?? "");
  await expect(first.getByText(/^In common:/)).toBeVisible();
  const slugs = await list
    .getByRole("heading")
    .getByRole("link")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")?.split("/").at(-1)));
  expect(slugs.length).toBeGreaterThan(3);
  expect(slugs).not.toContain("hades");

  const wish = first.getByRole("button", { name: `Wishlist ${closest}` });
  await wish.click();
  await expect(wish).toHaveAttribute("aria-pressed", "true");
  // The ones they've played say so.
  await rateGames(handle, { [slugs[1] ?? ""]: 9 });
  await haveGames(handle, { [slugs[1] ?? ""]: "finished" });
  await page.reload();
  await expect(wish).toHaveAttribute("aria-pressed", "true");
  await expect(list.nth(1).getByText("Played, 4½ blocks")).toBeAttached();
  await expect(list.nth(1).getByText("Finished", { exact: true })).toBeVisible();
  await audit(page);

  // From one list to the next.
  await page.getByRole("navigation", { name: "More lists" }).getByRole("link").first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Games like ${closest}`);
});

test("visitors who arrive from a search engine get the list, and a way to keep it", async ({
  page,
}) => {
  await page.goto("/games-like/hades");
  await expect(page).toHaveTitle(/^Games like Hades: \d+ to play next/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    /\/games-like\/hades$/,
  );
  const data = await page.locator('script[type="application/ld+json"]').textContent();
  const first = page.getByRole("main").getByRole("list").first().getByRole("listitem").first();
  expect(JSON.parse(data ?? "")).toMatchObject({
    "@type": "ItemList",
    itemListElement: expect.arrayContaining([
      expect.objectContaining({
        position: 1,
        name: await first.getByRole("heading").textContent(),
      }),
    ]),
  });
  await expect(first.getByRole("link", { name: /^Wishlist/ })).toHaveAttribute("href", "/sign-in");
  await expect(
    page.getByRole("main").getByRole("link", { name: "Create your free card" }),
  ).toBeVisible();
  const picture = await page.request.get("/games-like/hades/opengraph-image");
  expect(picture.headers()["content-type"]).toBe("image/png");
});

test("a game that few people know has no list, only its page", async ({ page }) => {
  expect((await page.request.get("/games-like/no-such-game")).status()).toBe(404);
  // The best known are kept for a day, from the first time they're needed: this one is new.
  await page.request.get("/games-like/hades");
  const game = await announceGame(`Mystery ${Date.now().toString(36)}`, "2027-06-10");
  try {
    await page.goto(`/games-like/${game.slug}`);
    await expect(page).toHaveURL(new RegExp(`/games/${game.slug}$`));
  } finally {
    await game.gone();
  }
});

import { expect, test } from "@playwright/test";
import { rateGames } from "./database";
import { audit, signUp } from "./helpers";

test("a player's games by rating make a tier list anyone can see", async ({ browser, page }) => {
  const context = await browser.newContext();
  const handle = await signUp(await context.newPage(), "tiers");
  await context.close();

  // Before the first rating there's nothing to show or share.
  await page.goto(`/u/${handle}/ratings`);
  await expect(page.getByText("No ratings yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Share" })).toHaveCount(0);
  expect((await page.request.get(`/u/${handle}/ratings/opengraph-image`)).status()).toBe(404);

  await rateGames(handle, { hades: 10, celeste: 10, "hollow-knight": 9, "stardew-valley": 1 });

  // From the diary, whose tab it stays on.
  await page.goto(`/u/${handle}/diary`);
  await page.getByRole("link", { name: "Ratings", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/u/${handle}/ratings$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    `Player ${handle}'s games, by rating`,
  );
  await expect(page.getByText("4 games, 3.8 blocks on average.")).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Profile sections" }).getByRole("link", { name: "Diary" }),
  ).toHaveAttribute("aria-current", "page");
  // The highest first, each with its games.
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["5", "4½", "½"]);
  const rows = page.locator("main ol > li");
  await expect(rows.nth(0).getByTitle("Hades")).toBeVisible();
  await expect(rows.nth(0).getByTitle("Celeste")).toBeVisible();
  await expect(rows.nth(1).getByTitle("Hollow Knight")).toBeVisible();
  await expect(rows.nth(2).getByTitle("Stardew Valley")).toBeVisible();
  await audit(page);
  const picture = await page.request.get(`/u/${handle}/ratings/opengraph-image`);
  expect(picture.headers()["content-type"]).toBe("image/png");

  // One rating on its own; anything that isn't one shows them all.
  await page.goto(`/u/${handle}/ratings?blocks=5`);
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(
    `Games Player ${handle} gave 5 out of 5`,
  );
  await expect(page.locator("main .game-card")).toHaveCount(2);
  await audit(page);
  await page.getByRole("link", { name: "All ratings" }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(3);
  await page.goto(`/u/${handle}/ratings?blocks=99&blocks=x`);
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(3);
  await page.goto(`/u/${handle}/ratings?blocks=3`);
  await expect(page).toHaveURL(new RegExp(`/u/${handle}/ratings$`));

  // And from the chart of ratings in their stats.
  await page.goto(`/u/${handle}/stats`);
  await page.getByRole("link", { name: "See every game" }).click();
  await expect(page).toHaveURL(new RegExp(`/u/${handle}/ratings$`));
});

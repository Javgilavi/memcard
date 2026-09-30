import { expect, test } from "@playwright/test";
import { gameCardLinks } from "./helpers";

test("browse loads more games as you scroll and filters by genre", async ({ page }) => {
  await page.goto("/games");
  await expect(gameCardLinks(page)).toHaveCount(30);
  await page.getByRole("button", { name: "Load more" }).scrollIntoViewIfNeeded();
  await expect.poll(() => gameCardLinks(page).count()).toBeGreaterThan(30);

  await page.getByRole("link", { name: /^Indie/ }).click();
  await expect(page).toHaveURL(/genre=indie/);
  await expect(page.getByText("Indie games, all of them.")).toBeVisible();

  await page.getByRole("link", { name: "Newest" }).click();
  await expect(page).toHaveURL(/sort=newest/);
  await expect(page).toHaveURL(/genre=indie/);
});

test("game pages link to the exact Steam page and search other stores", async ({ page }) => {
  await page.goto("/games/hades");
  await expect(page.getByRole("link", { name: "Steam", exact: true })).toHaveAttribute(
    "href",
    "https://store.steampowered.com/app/1145360/",
  );
  await expect(page.getByRole("link", { name: /Search Epic Games Store/ })).toHaveAttribute(
    "href",
    /q=Hades/,
  );
  await expect(page.getByRole("heading", { name: "You might also like" })).toBeVisible();
});

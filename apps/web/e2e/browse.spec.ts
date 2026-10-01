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

test("games carry labels, award winners are marked, and labels filter Browse", async ({ page }) => {
  await page.goto("/games/elden-ring");
  await expect(page.getByRole("link", { name: "★ Game of the Year 2022" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Soulslike" })).toBeVisible();
  await expect(page.getByRole("link", { name: "ESRB Mature 17+" })).toBeVisible();

  await page.getByRole("link", { name: "Soulslike" }).click();
  await expect(page).toHaveURL(/tag=soulslike/);
  await expect(page.getByRole("link", { name: "Remove filter Soulslike" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Elden Ring/ }).first()).toBeVisible();

  await page.getByRole("link", { name: "Remove filter Soulslike" }).click();
  await expect(page).not.toHaveURL(/tag=/);
});

test("Browse has a Coming soon tab for announced games", async ({ page }) => {
  await page.goto("/games");
  await page.getByRole("link", { name: "Coming soon" }).click();
  await expect(page).toHaveURL(/sort=upcoming/);
  await expect(page.getByRole("link", { name: "Coming soon" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

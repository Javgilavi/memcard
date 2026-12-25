import { expect, test } from "@playwright/test";
import { logFinished, signUp } from "./helpers";

test("Wrapped sums up the year from the player's saves", async ({ page }) => {
  const handle = await signUp(page, "wrap");
  const year = new Date().getUTCFullYear();

  // An empty year first.
  await page.goto(`/u/${handle}/wrapped`);
  await expect(page).toHaveURL(new RegExp(`/u/${handle}/wrapped/${year}$`));
  await expect(page.getByText(`Nothing saved in ${year}`)).toBeVisible();

  await page.goto("/games/hades");
  await logFinished(page, 5, "Perfect.");
  await page.goto("/games/celeste");
  await logFinished(page, 3);

  // Stats points to it; Wrapped shows the year's numbers and highlights.
  await page.goto(`/u/${handle}/stats`);
  await page.getByRole("link", { name: "Open Wrapped" }).click();
  await expect(page).toHaveURL(new RegExp(`/u/${handle}/wrapped/${year}$`));
  await expect(page.getByRole("heading", { name: String(year), level: 1 })).toBeVisible();
  await expect(page.getByText("Played 2 · Finished 2")).toBeVisible();
  const best = page.locator("section", {
    has: page.getByRole("heading", { name: "Best of the year" }),
  });
  await expect(best.getByText("Hades").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "The year on one shelf" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Share" }).first()).toBeVisible();

  // The tab opens it from its top too, wherever the profile was scrolled to.
  await page.goto(`/u/${handle}/diary`);
  await page.getByRole("link", { name: "Wrapped", exact: true }).click();
  await expect(page.getByRole("heading", { name: String(year), level: 1 })).toBeInViewport();
  await expect(page.getByRole("link", { name: `Player ${handle} @${handle}` })).toBeInViewport();

  // It shares as its own card.
  const image = await page.locator('meta[property="og:image"]').first().getAttribute("content");
  expect(image).toContain(`/wrapped/${year}/opengraph-image`);
  const card = await page.request.get(image!);
  expect(card.headers()["content-type"]).toBe("image/png");

  // Years that can't have a Wrapped are not found.
  expect((await page.request.get(`/u/${handle}/wrapped/1999`)).status()).toBe(404);
  expect((await page.request.get(`/u/${handle}/wrapped/${year + 1}`)).status()).toBe(404);
});

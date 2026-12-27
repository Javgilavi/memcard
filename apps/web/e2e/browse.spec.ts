import { expect, test } from "@playwright/test";
import { oldConsoleGame } from "./database";
import { audit, gameCardLinks } from "./helpers";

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
  await expect(page.getByRole("heading", { name: "Games like Hades" })).toBeVisible();
});

test("a game's facts come before what people wrote about it, beside it on a wide screen", async ({
  page,
}, { project }) => {
  await page.goto("/games/hades");
  const facts = page.locator("dl", { hasText: "Developer" });
  const reviews = page.getByRole("heading", { name: "Reviews" });
  const [factsBox, reviewsBox] = [await facts.boundingBox(), await reviews.boundingBox()];
  if (!factsBox || !reviewsBox) throw new Error("The page has no facts or no reviews");
  if (project.name === "mobile") expect(factsBox.y + factsBox.height).toBeLessThan(reviewsBox.y);
  else expect(factsBox.x).toBeGreaterThan(reviewsBox.x + reviewsBox.width);
});

test("games carry labels, award winners are marked, and labels filter Browse", async ({ page }) => {
  await page.goto("/games/elden-ring");
  // One award label for every winner; the year is the release date.
  const award = page.getByRole("link", { name: "★ Game of the Year", exact: true }).first();
  await expect(award).toBeVisible();
  await expect(page.getByRole("link", { name: "Soulslike" })).toBeVisible();
  await expect(page.getByRole("link", { name: "ESRB Mature 17+" })).toBeVisible();

  await page.getByRole("link", { name: "Soulslike" }).click();
  await expect(page).toHaveURL(/tag=soulslike/);
  await expect(page.getByRole("link", { name: "Remove filter Soulslike" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Elden Ring/ }).first()).toBeVisible();

  await page.getByRole("link", { name: "Remove filter Soulslike" }).click();
  await expect(page).not.toHaveURL(/tag=/);

  // The award filter lists winners from every year.
  await page.goto("/games?tag=goty");
  await expect(page.getByRole("link", { name: /^Elden Ring/ }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /^The Witcher 3/ }).first()).toBeVisible();
});

test("search suggestions show award winners", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox", { name: "Search games" }).fill("witcher 3");
  await expect(
    page.getByRole("option", { name: /The Witcher 3: Wild Hunt.*Game of the Year/ }),
  ).toBeVisible();
});

test("genre chips scroll with arrows when they don't fit", async ({ page, isMobile }) => {
  test.skip(isMobile, "phones scroll the row by swiping");
  await page.goto("/games");
  const genres = page.getByRole("navigation", { name: "Genres" });
  const right = genres.getByRole("button", { name: "Scroll right" });
  const left = genres.getByRole("button", { name: "Scroll left" });
  await expect(right).toHaveCSS("opacity", "1");
  await expect(left).toHaveCSS("opacity", "0");
  await right.click();
  await expect(left).toHaveCSS("opacity", "1");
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

test("a game we have no official art of has a label we drew, and says so", async ({ page }) => {
  await page.goto("/games?tag=goty");
  await page
    .getByRole("link", { name: /^Grand Theft Auto VI/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/games\/grand-theft-auto-vi$/);
  await expect(page.getByText("A label we drew ourselves, not official art")).toBeVisible();
  await audit(page);

  await page.goto("/games/hades");
  await expect(page.getByRole("heading", { level: 1, name: "Hades" })).toBeVisible();
  await expect(page.getByText("A label we drew ourselves")).toHaveCount(0);
});

test("a famous game without a cover is in the lists, with a scene of its genre", async ({
  page,
}) => {
  const game = await oldConsoleGame("Mode 7 Grand Prix");
  try {
    await page.goto(`/games?platform=${game.platform}`);
    await expect(gameCardLinks(page)).toHaveCount(1);
    const scene = page.getByRole("img", { name: "Mode 7 Grand Prix" }).locator("img");
    await expect(scene).toHaveAttribute("src", /^\/covers\/scenes\/racing-\d\.webp$/);
    await expect
      .poll(() => scene.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    await audit(page);

    await gameCardLinks(page).click();
    await expect(page.getByRole("heading", { level: 1, name: "Mode 7 Grand Prix" })).toBeVisible();
    await audit(page);
    // What people get when the link is shared.
    const picture = await page.request.get(`/games/${game.slug}/opengraph-image`);
    expect(picture.headers()["content-type"]).toBe("image/png");
  } finally {
    await game.gone();
  }
});

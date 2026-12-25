import { expect, test } from "@playwright/test";
import { makeShelf, rateGames } from "./database";
import { audit, signUp } from "./helpers";

test("a studio's page has its games and says which ones you've played", async ({ page }) => {
  const handle = await signUp(page, "studio");
  await rateGames(handle, { "elden-ring": 10, "dark-souls-iii": 8, hades: 9 });
  await page.goto("/games/elden-ring");
  await page.getByRole("link", { name: "FromSoftware" }).first().click();
  await expect(page).toHaveURL(/\/studios\/fromsoftware$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("FromSoftware");
  await expect(page.getByText(/^You've played 2 of \d+$/)).toBeVisible();
  await expect(page.getByText("4.5 on average")).toBeVisible();
  const games = page.getByRole("main").getByRole("listitem");
  const card = (title: string) => games.filter({ has: page.getByTitle(title, { exact: true }) });
  await expect(card("Elden Ring").getByText("Played, 5 blocks")).toBeAttached();
  await expect(card("Dark Souls III").getByText("Played, 4 blocks")).toBeAttached();
  await expect(card("Bloodborne")).toBeVisible();
  await expect(card("Bloodborne").getByText(/^Played/)).toHaveCount(0);
  await expect(card("Hades")).toHaveCount(0);
  await audit(page);

  await page.getByRole("link", { name: "Oldest" }).click();
  await expect(page).toHaveURL(/\/studios\/fromsoftware\?sort=oldest$/);
  await expect(games.first().getByTitle("Dark Souls", { exact: true })).toBeVisible();
  // Only the ones they also brought out, in the same order.
  await page.getByRole("link", { name: /^Published/ }).click();
  await expect(page).toHaveURL(/as=publisher&sort=oldest$/);
  await expect(card("Elden Ring")).toHaveCount(0);
  await expect(page.getByText(/^You've played \d+ of \d+$/)).toBeVisible();

  // The studios they play most are in their stats, and lead here too.
  await page.goto(`/u/${handle}/stats`);
  await page
    .getByRole("figure")
    .filter({ hasText: "Studios you play most" })
    .getByRole("link", { name: "FromSoftware" })
    .click();
  await expect(page).toHaveURL(/\/studios\/fromsoftware$/);
});

test("visitors find a studio by its name, and an invitation to keep track of it", async ({
  page,
}) => {
  await page.goto("/search?q=from+software");
  await page.getByRole("link", { name: /^FromSoftware \d+$/ }).click();
  await expect(page).toHaveURL(/\/studios\/fromsoftware$/);
  await expect(page.getByTitle("Elden Ring")).toBeVisible();
  // The page they share a copy of says nothing about anyone.
  await expect(page.getByText(/You've played/)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Create your free card" })).toBeVisible();
  await audit(page);
  // A page past the end, and a studio nobody knows.
  await page.goto("/studios/fromsoftware?page=99");
  await expect(page).toHaveURL(/\/studios\/fromsoftware$/);
  expect((await page.request.get("/studios/no-such-studio")).status()).toBe(404);
  const picture = await page.request.get("/studios/fromsoftware/opengraph-image");
  expect(picture.headers()["content-type"]).toBe("image/png");
});

test("a shelf says how many of its games you've played, but not to who made it", async ({
  page,
  browser,
}) => {
  const owner = await signUp(page, "shelfowner");
  await rateGames(owner, { hades: 9, celeste: 8, "hollow-knight": 10 });
  const shelf = await makeShelf(owner, "Three to play", ["hades", "celeste", "hollow-knight"]);
  await page.goto(shelf);
  await expect(page.getByRole("heading", { name: "Three to play" })).toBeVisible();
  await expect(page.getByText(/^You've played/)).toHaveCount(0);

  const reader = await (await browser.newContext()).newPage();
  await rateGames(await signUp(reader, "shelfreader"), { celeste: 7 });
  await reader.goto(shelf);
  await expect(reader.getByText("You've played 1 of 3")).toBeVisible();
  await expect(reader.getByText("Played, 3½ blocks")).toHaveCount(1);
  await audit(reader);
  await reader.context().close();
});

import { expect, test } from "@playwright/test";
import { titleWithin } from "../src/lib/title-within";
import { announceGame, haveGames, rateGames } from "./database";
import { audit, signUp } from "./helpers";

test("a game leads to its series, which says which of its games you've played", async ({
  page,
}) => {
  const handle = await signUp(page, "series");
  await rateGames(handle, { "dark-souls-iii": 9, portal: 10 });
  await haveGames(handle, { "portal-2": "finished" });
  const main = page.getByRole("main");

  // The game's page has the rest of its series, without its own remaster: that's on the page already.
  await page.goto("/games/dark-souls");
  const more = page.getByRole("region", { name: "More from Dark Souls" });
  await expect(more.getByRole("listitem")).toHaveCount(1);
  await expect(more.getByTitle("Dark Souls III", { exact: true })).toBeVisible();
  await expect(more.getByText("Played, 4½ blocks")).toBeAttached();
  // And what's in that row isn't among the games like it.
  const similar = page.getByRole("region", { name: "Games like Dark Souls" });
  await expect(similar.getByRole("listitem").first()).toBeVisible();
  await expect(similar.getByTitle("Dark Souls III", { exact: true })).toHaveCount(0);
  await audit(page);

  await main.getByRole("definition").getByRole("link", { name: "Dark Souls" }).click();
  await expect(page).toHaveURL(/\/series\/dark-souls$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dark Souls");
  await expect(page.getByText("You've played 1 of 3")).toBeVisible();
  const games = main.getByRole("listitem");
  const titles = () =>
    games.getByTitle(/./).evaluateAll((all) => all.map((one) => one.getAttribute("title")));
  // In the order they came out, unless told otherwise.
  expect(await titles()).toEqual(["Dark Souls", "Dark Souls III", "Dark Souls: Remastered"]);
  await expect(games.nth(1).getByText("Played, 4½ blocks")).toBeAttached();
  await audit(page);
  await main.getByRole("link", { name: "Newest" }).click();
  await expect(page).toHaveURL(/\/series\/dark-souls\?sort=newest$/);
  await expect(games.first().getByTitle("Dark Souls: Remastered")).toBeVisible();

  // The series they play most are in their stats.
  await page.goto(`/u/${handle}/stats`);
  await page
    .getByRole("figure")
    .filter({ hasText: "Series you play most" })
    .getByRole("link", { name: "Portal" })
    .click();
  await expect(page).toHaveURL(/\/series\/portal$/);
  await expect(page.getByText("You've played all 2")).toBeVisible();
});

test("the next game of a series can be wished for, and is suggested to whoever plays it", async ({
  page,
}) => {
  const title = `Next Persona ${Date.now().toString(36)}`;
  const day = new Date(Date.now() + 50 * 86_400_000);
  // Those two days stand for "some day that year".
  if (/-(12-31|01-01)$/.test(day.toISOString().slice(0, 10))) day.setUTCDate(day.getUTCDate() + 3);
  const game = await announceGame(title, day.toISOString().slice(0, 10), "persona");
  try {
    const handle = await signUp(page, "nextone");
    await rateGames(handle, { "persona-5-royal": 10 });
    await page.goto("/series/persona");
    const wish = page
      .getByRole("region", { name: "What's next" })
      .getByRole("button", { name: `Wishlist ${title}` });
    await wish.click();
    await expect(wish).toHaveAttribute("aria-pressed", "true");
    await audit(page);

    // The calendar starts with it.
    await page.goto("/releases");
    const picked = page.getByRole("region", { name: "Picked for you" });
    const its = picked.getByRole("listitem").filter({ has: page.getByTitle(title) });
    await expect(its.getByText("Next in Persona")).toBeVisible();
    await expect(its.getByRole("button", { name: `Wishlist ${title}` })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // Its page says which series it's in too.
    await its.getByTitle(title).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.getByRole("region", { name: "More from Persona" })).toBeVisible();
  } finally {
    await game.gone();
  }
});

test("among the games of a series, long titles keep what tells them apart", () => {
  const called = (title: string, series: string) => {
    const { start, rest } = titleWithin(title, series);
    return start ? `${start}| ${rest}` : rest;
  };
  const zelda = "The Legend of Zelda";
  expect(called("The Legend of Zelda: Breath of the Wild", zelda)).toBe("Breath of the Wild");
  expect(called("THE LEGEND OF ZELDA - Link's Awakening", zelda)).toBe("Link's Awakening");
  expect(called("The Witcher 3: Wild Hunt", "The Witcher")).toBe("3: Wild Hunt");
  expect(called("Final Fantasy VII Remake", "Final Fantasy")).toBe("VII Remake");
  // A number says little without its name, which may be cut: "Final Fanta… VII".
  expect(called("Final Fantasy VII", "Final Fantasy")).toBe("Final Fantasy | VII");
  expect(called("Final Fantasy XIII-2", "Final Fantasy")).toBe("Final Fantasy | XIII-2");
  // Whole: what fits, what goes on after the name, and other names.
  for (const [title, series] of [
    ["Dark Souls III", "Dark Souls"],
    [zelda, zelda],
    ["Ori and the Will of the Wisps", "Ori"],
    ["Halogen: The Lost Element", "Halo"],
    ["Hyrule Warriors: Age of Calamity", zelda],
  ] as const)
    expect(called(title, series)).toBe(title);
});

test("visitors find a series by its name, and an invitation to keep track of it", async ({
  page,
}) => {
  await page.goto("/search?q=zelda");
  await page.getByRole("link", { name: /^The Legend of Zelda \d+$/ }).click();
  await expect(page).toHaveURL(/\/series\/the-legend-of-zelda$/);
  // Or as they type, after the game called just that. Choosing a game to log never offers series.
  const search = page.getByRole("combobox", { name: "Search games" });
  // Left where it last clicked, the pointer would choose an option too.
  await page.mouse.move(0, 0);
  await search.fill("hades");
  const options = page.getByRole("option");
  await expect(options.first()).toHaveAccessibleName(/^Hades 2020$/);
  await expect(options.nth(1)).toHaveAccessibleName("Hades Series · 2 games");
  await audit(page);
  await search.press("ArrowDown");
  await search.press("ArrowDown");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/series\/hades$/);
  await search.fill("zeld");
  await options.first().click();
  await expect(page).toHaveURL(/\/series\/the-legend-of-zelda$/);
  await expect(page).toHaveTitle(/^The Legend of Zelda games in order/);
  await expect(page.getByTitle("The Legend of Zelda: Breath of the Wild")).toBeVisible();
  // The page they share a copy of says nothing about anyone.
  await expect(page.getByText(/You've played/)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Create your free card" })).toBeVisible();
  // A page past the end, and a series nobody knows.
  await page.goto("/series/the-legend-of-zelda?page=99");
  await expect(page).toHaveURL(/\/series\/the-legend-of-zelda$/);
  expect((await page.request.get("/series/no-such-series")).status()).toBe(404);
  const picture = await page.request.get("/series/the-legend-of-zelda/opengraph-image");
  expect(picture.headers()["content-type"]).toBe("image/png");
});

import { expect, type Page, test } from "@playwright/test";
import { endYear, rateGames } from "./database";
import { audit, logFinished, signUp } from "./helpers";

const today = new Date().toISOString().slice(0, 10);
const year = Number(today.slice(0, 4));

/** Another player, signed up in a browser of their own. */
async function anotherPlayer(page: Page, prefix: string) {
  const context = await page.context().browser()!.newContext();
  const handle = await signUp(await context.newPage(), prefix);
  await context.close();
  return handle;
}

test("Wrapped sums up the year from the player's saves", async ({ page }) => {
  const handle = await signUp(page, "wrap");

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

test("a year that's over is news, and leads to it", async ({ page }) => {
  const past = year - 1;
  const handle = await signUp(page, "newyear");
  await rateGames(handle, { hades: 10, celeste: 9, "hollow-knight": 8 }, `${past}-06-20`);
  await endYear(handle, past);
  await page.goto("/notifications");
  const news = page.getByRole("link", { name: `Unread: Your ${past} in games is ready` });
  await expect(news).toBeVisible();
  await audit(page);
  await news.click();
  await expect(page).toHaveURL(new RegExp(`/u/${handle}/wrapped/${past}$`));
  await expect(page.getByText("Played 3 · Finished 3")).toBeVisible();
});

test("Home looks back on the year around New Year, until you close it", async ({ page }) => {
  const handle = await signUp(page, "lookback");
  // In January, people still look back on the year before.
  const past = today.slice(5, 7) === "01" ? year - 1 : year;
  const strip = page.getByRole("region", { name: `Your ${past} in games` });
  await rateGames(handle, { hades: 10, celeste: 9 }, `${past}-01-20`);
  await page.goto("/");
  await expect(page.getByRole("region", { name: "First steps" })).toBeVisible();
  // Two games aren't much of a year.
  await expect(strip).toHaveCount(0);

  await rateGames(handle, { "hollow-knight": 8 }, `${past}-01-21`);
  await page.reload();
  await expect(page.getByRole("region", { name: "First steps" })).toBeVisible();
  if (!["12", "01"].includes(today.slice(5, 7))) {
    await expect(strip).toHaveCount(0);
    return;
  }
  await expect(strip.getByText("Played 3 · Finished 3")).toBeVisible();
  await audit(page);
  await strip.getByRole("link", { name: "Open your Wrapped" }).click();
  await expect(page).toHaveURL(new RegExp(`/u/${handle}/wrapped/${past}$`));
  // The goal for the next year waits at its end, not on Home, until this is closed.
  await expect(page.getByRole("link", { name: "Set a goal" })).toBeVisible();
  await page.goBack();
  await expect(strip).toBeVisible();
  await expect(page.getByRole("link", { name: "Set a goal" })).toHaveCount(0);
  await strip.getByRole("button", { name: "Close Wrapped" }).click();
  await expect(strip).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("region", { name: "First steps" })).toBeVisible();
  await expect(strip).toHaveCount(0);
});

test("a year with many ratings is a tier list, next to the years of who you follow", async ({
  page,
}) => {
  const handle = await signUp(page, "yearrows");
  const friend = await anotherPlayer(page, "yearfriend");
  await rateGames(
    handle,
    {
      hades: 10,
      celeste: 10,
      "hollow-knight": 9,
      "portal-2": 8,
      undertale: 8,
      limbo: 7,
      inside: null,
    },
    `${year}-01-01`,
  );
  await rateGames(handle, { "stardew-valley": 2 }, `${year - 1}-05-10`);
  await rateGames(friend, { hades: 6, celeste: 7 }, `${year}-01-01`);
  await page.goto(`/u/${friend}`);
  await page.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(page.getByRole("button", { name: "Following" })).toBeEnabled();

  await page.goto(`/u/${handle}/wrapped/${year}`);
  const shelf = page.locator("section", {
    has: page.getByRole("heading", { name: "The year on one shelf" }),
  });
  await expect(shelf.getByRole("heading", { level: 3 })).toHaveText([
    "5",
    "4½",
    "4",
    "3½",
    "Also played",
  ]);
  const rows = shelf.locator("ol > li");
  await expect(rows.nth(0).getByTitle("Celeste")).toBeVisible();
  await expect(rows.nth(4).getByTitle("Inside")).toBeVisible();
  await expect(shelf.getByTitle("Stardew Valley")).toHaveCount(0);
  // Next to the year before, and to what friends played.
  await expect(page.getByText(`1 in ${year - 1}`).first()).toBeVisible();
  const friends = page.locator("section", {
    has: page.getByRole("heading", { name: `${year} for the people you follow` }),
  });
  await audit(page);
  await friends.getByRole("link", { name: `Player ${friend} 2 games` }).click();
  await expect(page).toHaveURL(new RegExp(`/u/${friend}/wrapped/${year}$`));
  await expect(page.getByRole("button", { name: "Picture for stories" })).toHaveCount(0);
  await page.getByRole("link", { name: `Your ${year}` }).click();
  await expect(page).toHaveURL(new RegExp(`/u/${handle}/wrapped/${year}$`));
});

test("the year as a picture for stories: look at it, save it, send it to an app", async ({
  page,
}) => {
  // A phone that shares files, and remembers what it was given.
  await page.addInitScript(() => {
    navigator.canShare = () => true;
    navigator.share = async (data) => {
      document.title = `Shared ${data?.files?.map((file) => file.name)}`;
    };
  });
  const handle = await signUp(page, "story");
  const picture = `/u/${handle}/wrapped/${year}/story`;
  expect((await page.request.get(picture)).status()).toBe(404);
  await rateGames(handle, { hades: 10, celeste: 9 }, `${year}-01-01`);
  await page.goto(`/u/${handle}/wrapped/${year}`);

  // The first try fails: it says so, and asks again.
  await page.route(`**${picture}*`, (route) => route.abort(), { times: 1 });
  await page.getByRole("button", { name: "Picture for stories" }).click();
  const dialog = page.getByRole("dialog", { name: `Your ${year}, ready to post` });
  await expect(dialog.getByText("The picture couldn't be drawn.")).toBeVisible();
  await dialog.getByRole("button", { name: "Try again" }).click();
  const image = dialog.getByRole("img", { name: `Player ${handle}'s ${year} in games` });
  await expect(image).toBeVisible();
  // As tall as a phone's screen.
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]))
    .toEqual([1080, 1920]);
  await audit(page);
  await expect(dialog.getByRole("link", { name: "Save picture" })).toHaveAttribute(
    "download",
    `memcard-${year}.png`,
  );
  await dialog.getByRole("button", { name: "Share" }).click();
  await expect(page).toHaveTitle(`Shared memcard-${year}.png`);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
});

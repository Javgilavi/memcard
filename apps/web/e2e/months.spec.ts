import { expect, test } from "@playwright/test";
import { endMonth, giveLongName, playedOnDays, rateGames } from "./database";
import { audit, signUp } from "./helpers";

/** The month before this one, "YYYY-MM": over whatever day it is. */
const now = new Date();
const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0))
  .toISOString()
  .slice(0, 7);
const name = new Date(`${month}-01`).toLocaleDateString("en-GB", {
  month: "long",
  timeZone: "UTC",
});
const year = month.slice(0, 4);

test("a month in games is a calendar of what was played, and a picture of it", async ({
  browser,
  page,
}) => {
  const handle = await signUp(page, "month");
  await page.goto(`/u/${handle}/months/${month}`);
  await expect(page.getByText(`Nothing saved in ${name} ${year}`)).toBeVisible();

  await rateGames(handle, { hades: 10 }, `${month}-05`);
  await playedOnDays(handle, "celeste", {
    [`${month}-05`]: 45,
    [`${month}-06`]: 90,
    [`${month}-20`]: 30,
  });
  // The latest month with something in it.
  await page.goto(`/u/${handle}/months`);
  await expect(page).toHaveURL(new RegExp(`/u/${handle}/months/${month}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    `${name}Player ${handle}'s ${name} ${year} in games`,
  );
  await expect(page.getByText("Played 2 · Finished 1 · 2.8 h logged")).toBeVisible();
  const calendar = page.getByRole("region", { name: "What was played each day" });
  await expect(calendar.getByRole("link")).toHaveCount(3);
  for (const day of [
    `5 ${name}: Hades, finished, and one more game, 45m`,
    `6 ${name}: Celeste, 1h 30m`,
    `20 ${name}: Celeste, 30m`,
  ])
    await expect(calendar.getByRole("link", { name: day, exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Best of the month" })).toBeVisible();
  await audit(page);

  await page.getByRole("button", { name: "Picture for stories" }).click();
  const image = page
    .getByRole("dialog", { name: `Your ${name}, ready to post` })
    .getByRole("img", { name: `Player ${handle}'s ${name} ${year} in games` });
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]))
    .toEqual([1080, 1920]);

  // Anyone can look, on a page that shares as a card of its own.
  const visitor = await browser.newPage();
  await visitor.goto(`/u/${handle}/months/${month}`);
  await expect(visitor.getByRole("button", { name: "Share" })).toBeVisible();
  await expect(visitor.getByRole("button", { name: "Picture for stories" })).toHaveCount(0);
  const card = await visitor.locator('meta[property="og:image"]').first().getAttribute("content");
  expect(card).toContain(`/months/${month}/opengraph-image`);
  expect((await visitor.request.get(card!)).headers()["content-type"]).toBe("image/png");
  await visitor.close();

  expect(await (await page.request.get("/robots.txt")).text()).toContain("Disallow: /u/*/months");

  // Months that don't exist, or haven't come, are not found.
  for (const wrong of [`${year}-13`, "1999-12", `${now.getUTCFullYear() + 1}-12`, year])
    expect((await page.request.get(`/u/${handle}/months/${wrong}`)).status()).toBe(404);
});

test("the diary, Wrapped and a notification lead to each month", async ({ page }) => {
  const handle = await signUp(page, "monthly");
  await giveLongName(handle);
  await rateGames(handle, { hades: 10, celeste: 9 }, `${month}-11`);
  await rateGames(handle, { "hollow-knight": 8 }, `${Number(year) - 1}-03-02`);
  const there = new RegExp(`/u/${handle}/months/${month}$`);

  await page.goto(`/u/${handle}/diary`);
  await page.getByRole("link", { name: `${name} ${year}` }).click();
  await expect(page).toHaveURL(there);
  await expect(page.getByText("Played 2 · Finished 2")).toBeVisible();
  await page.getByRole("link", { name: `March ${Number(year) - 1}` }).click();
  await expect(page.getByText("Played 1 · Finished 1")).toBeVisible();
  await page.getByRole("link", { name: `${name} ${year}` }).click();
  await expect(page).toHaveURL(there);

  await page.goto(`/u/${handle}/wrapped/${year}`);
  await page
    .getByRole("navigation", { name: "Month by month" })
    .getByRole("link", { name, exact: true })
    .click();
  await expect(page).toHaveURL(there);

  await endMonth(handle, month);
  await page.goto("/notifications");
  await page.getByRole("link", { name: `Unread: Your ${name} in games is ready` }).click();
  await expect(page).toHaveURL(there);
});

test("Home looks back on the last month in the first days of the next, until you close it", async ({
  page,
}) => {
  const handle = await signUp(page, "lastmonth");
  await rateGames(handle, { hades: 10, celeste: 9 }, `${month}-11`);
  const strip = page.getByRole("region", { name: `Your ${name} in games` });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "First steps" })).toBeVisible();
  // January has the whole year to look back on.
  if (now.getUTCDate() > 7 || now.getUTCMonth() === 0) {
    await expect(strip).toHaveCount(0);
    return;
  }
  await expect(strip.getByText("Played 2 · Finished 2")).toBeVisible();
  await audit(page);
  await strip.getByRole("button", { name: "Close your month in games" }).click();
  await expect(strip).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("region", { name: "First steps" })).toBeVisible();
  await expect(strip).toHaveCount(0);
});

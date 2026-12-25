import { expect, test } from "@playwright/test";
import { announceGame } from "./database";
import { audit, runHourlyJob, signUp } from "./helpers";

const dayIn = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

test("a game you wait for counts the days, and tells you when it's out", async ({ page }) => {
  // 31 December and 1 January stand for "some day that year".
  const days = [11, 14].find((n) => !/-(12-31|01-01)$/.test(dayIn(n)))!;
  const title = `Nine Lives ${Date.now().toString(36)}`;
  const game = await announceGame(title, dayIn(days));
  try {
    const main = page.getByRole("main");
    await page.goto(`/games/${game.slug}`);
    await expect(main).toContainText("With it on your wishlist, we'll tell you when it is.");
    await audit(page);

    const handle = await signUp(page, "waits");
    await page.goto(`/games/${game.slug}`);
    await expect(main).toContainText(`Comes out ${Number(dayIn(days).slice(8))} `);
    await expect(main).toContainText("Put it on your wishlist and we'll tell you when it is.");
    await page.getByRole("button", { name: "Wishlist", exact: true }).click();
    await expect(main).toContainText("It isn't out yet. We'll tell you when it is.");
    await audit(page);

    await page.goto("/");
    const awaited = page.getByRole("region", { name: "Coming out from your list" });
    await expect(awaited).toContainText(`in ${days} days`);
    await audit(page);
    // Lists say when, too.
    const year = dayIn(days).slice(0, 4);
    for (const list of [
      `/u/${handle}/queue?status=wishlist`,
      "/games?sort=upcoming&genre=puzzle&platform=win",
    ]) {
      await page.goto(list);
      const card = main.getByRole("listitem").filter({ hasText: title });
      await expect(card).toContainText(new RegExp(`${title}.*\\d ${"\\w+"} ${year}`, "s"));
      await audit(page);
    }

    // Nothing to tell until its day comes.
    expect((await runHourlyJob(page.request)).status()).toBe(200);
    await page.goto("/notifications");
    await expect(main).not.toContainText(title);
    await game.comesOut();
    await runHourlyJob(page.request);
    await page.reload();
    const news = page.getByRole("link", { name: `${title} is out` });
    await expect(news).toBeVisible();
    await expect(main).toContainText("You were waiting for this one.");
    await audit(page);
    await news.click();
    await expect(page).toHaveURL(new RegExp(`/games/${game.slug}$`));
    await expect(main).not.toContainText("It isn't out yet");
    await runHourlyJob(page.request);
    await page.goto("/notifications");
    await expect(news).toHaveCount(1);
  } finally {
    await game.gone();
  }
});

test("a game with only a year says the year, and doesn't count the days", async ({ page }) => {
  const year = new Date().getUTCFullYear() + 1;
  const game = await announceGame(`Some Day ${Date.now().toString(36)}`, `${year}-01-01`);
  try {
    await signUp(page, "waits");
    await page.goto(`/games/${game.slug}`);
    const main = page.getByRole("main");
    await expect(main).toContainText(`Comes out in ${year}`);
    await expect(main).not.toContainText(`January ${year}`);
    await page.getByRole("button", { name: "Wishlist", exact: true }).click();
    await expect(main).toContainText("We'll tell you when it is.");
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Coming out from your list" })).toHaveCount(0);
  } finally {
    await game.gone();
  }
});

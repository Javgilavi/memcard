import { expect, test } from "@playwright/test";
import { playedOnDays, rateGames, stoodStill } from "./database";
import { audit, signUp } from "./helpers";

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
const inWords = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

test("Home asks what became of the games that stand still, one at a time", async ({ page }) => {
  test.slow();
  const handle = await signUp(page, "still");
  // Someone who has been here for a while: the first steps are behind them.
  await rateGames(handle, { "portal-2": 9, celeste: 8, tunic: 7, inside: 8, journey: 9 });
  await playedOnDays(handle, "hades", { [daysAgo(41)]: 90, [daysAgo(30)]: 60 });
  await stoodStill(handle, "hades", 30);
  await stoodStill(handle, "hollow-knight", 50);
  await stoodStill(handle, "stardew-valley", 80);
  await stoodStill(handle, "disco-elysium", 5);

  await page.goto("/");
  const hide = page.getByRole("button", { name: "Hide the first steps" });
  if (await hide.isVisible()) await hide.click();
  await page.reload();

  // The one played last goes first, and the one marked five days ago isn't asked about.
  const about = (title: string) => page.getByRole("region", { name: `Still playing ${title}?` });
  await expect(about("Hades")).toContainText(`You last played it on ${inWords(daysAgo(30))}.`);
  await audit(page);
  await about("Hades").getByRole("button", { name: "Finished" }).click();

  // It's dated on the last day it was played, and can be rated right here.
  const how = page.getByRole("region", { name: "How was Hades?" });
  await expect(how).toContainText(`Finished on ${inWords(daysAgo(30))}, the last day you played.`);
  await expect(page.locator(":focus")).toContainText("How was Hades?");
  await expect(how.getByRole("link", { name: "Write about it" })).toHaveAttribute(
    "href",
    /^\/saves\/[0-9a-f-]+\/edit$/,
  );
  await audit(page);
  // With the keyboard: from the question to the blocks, up to four of them, and saved.
  await page.keyboard.press("Tab");
  for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Hades is rated")).toBeVisible();

  // Then the next one. With nothing logged, nobody knows since when.
  await expect(about("Hollow Knight")).toContainText("with nothing logged");
  await about("Hollow Knight").getByRole("button", { name: "Dropped" }).click();
  await expect(page.getByText("Hollow Knight is dropped")).toBeVisible();
  await about("Stardew Valley").getByRole("button", { name: "Still playing" }).click();
  await expect(page.getByText("Stardew Valley stays here")).toBeVisible();
  await expect(page.getByRole("region", { name: /^Still playing/ })).toHaveCount(0);
  // It isn't asked about again for a while.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Now playing" })).toBeVisible();
  await expect(page.getByRole("region", { name: /^Still playing/ })).toHaveCount(0);

  await page.goto(`/u/${handle}/queue?status=finished`);
  await expect(page.getByRole("link", { name: /Hades/ }).first()).toBeVisible();
  await page.goto(`/u/${handle}/queue?status=dropped`);
  await expect(page.getByRole("link", { name: /Hollow Knight/ }).first()).toBeVisible();
});

test("the question can be closed, and a lost connection doesn't lose it", async ({ page }) => {
  const handle = await signUp(page, "still");
  await rateGames(handle, { "portal-2": 9, celeste: 8, tunic: 7, inside: 8, journey: 9 });
  await stoodStill(handle, "hades", 30);
  await page.goto("/");
  const hide = page.getByRole("button", { name: "Hide the first steps" });
  if (await hide.isVisible()) await hide.click();
  await page.reload();

  const question = page.getByRole("region", { name: "Still playing Hades?" });
  await page.route("/", (route, request) =>
    request.method() === "POST" ? route.abort() : route.fallback(),
  );
  await question.getByRole("button", { name: "Paused" }).click();
  await expect(page.getByRole("status").filter({ hasText: /connection/i })).toBeVisible();
  await expect(question).toBeVisible();
  await page.unroute("/");

  await question.getByRole("button", { name: "Don't ask this month" }).click();
  await expect(question).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Now playing" })).toBeVisible();
  await expect(question).toHaveCount(0);
});

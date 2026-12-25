import { type Browser, expect, type Page, test } from "@playwright/test";
import { giveLongName, haveGames } from "./database";
import { audit, signUp } from "./helpers";

/** Someone who follows a player, in a browser of their own. */
async function follower(browser: Browser, of: string) {
  const page = await (await browser.newContext()).newPage();
  const handle = await signUp(page, "luis");
  await page.goto(`/u/${of}`);
  await page.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(page.getByRole("button", { name: "Following" })).toBeEnabled();
  return { page, handle, name: `Player ${handle}` };
}

const recommend = (page: Page) => page.getByRole("button", { name: "Recommend", exact: true });

/** What the scheduler does every hour. */
const everyHour = (page: Page) =>
  page.request.get("/api/cron/accounts", { headers: { authorization: "Bearer e2e-cron-secret" } });

test("choosing who to recommend a game to, and why", async ({ browser, page }) => {
  const ana = await signUp(page, "ana");
  await page.goto("/games/hades");
  await recommend(page).click();
  const dialog = page.getByRole("dialog", { name: "Recommend Hades" });
  await expect(dialog.getByText("nobody does yet")).toBeVisible();
  await audit(page);

  const luis = await follower(browser, ana);
  await giveLongName(luis.handle);
  const longName = "W".repeat(50);
  await page.goto("/games/hades");
  await recommend(page).click();
  const send = dialog.getByRole("button", { name: "Send" });
  await expect(send).toBeDisabled();
  // Hades is for one player.
  await expect(dialog.getByText("Let's play it together")).toHaveCount(0);
  await dialog.getByText("Play it for the story").click();
  await dialog.getByLabel(longName).check();
  // However long a name is, the dialog doesn't scroll sideways.
  expect(await dialog.evaluate((sheet) => sheet.scrollWidth - sheet.clientWidth)).toBe(0);
  await audit(page);
  await send.click();
  await expect(page.getByText(`Recommended to ${longName}.`)).toBeVisible();
  await expect(dialog).toBeHidden();
  // Once is enough.
  await recommend(page).click();
  await expect(dialog.getByLabel(longName)).toBeDisabled();
  await expect(dialog.getByText("You've recommended it already")).toBeVisible();
  await luis.page.context().close();
});

test("a game recommended to someone who plays it", async ({ browser, page }) => {
  const ana = await signUp(page, "ana");
  const luis = await follower(browser, ana);
  await page.goto("/games/hades");
  await recommend(page).click();
  const dialog = page.getByRole("dialog", { name: "Recommend Hades" });
  await dialog.getByText("Play it for the story").click();
  await dialog.getByLabel(luis.name).check();
  await dialog.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(`Recommended to ${luis.name}.`)).toBeVisible();

  await luis.page.goto("/notifications");
  const news = luis.page.getByRole("link", { name: `Player ${ana} recommends Hades` });
  await expect(news).toBeVisible();
  await expect(luis.page.getByRole("main")).toContainText("“Play it for the story”");
  await audit(luis.page);
  await luis.page.goto("/for-you");
  const row = luis.page.getByRole("region", { name: "Recommended to you" });
  await expect(row.getByRole("listitem")).toHaveCount(1);
  await expect(row).toContainText("“Play it for the story”");
  await audit(luis.page);
  await luis.page.goto("/notifications");
  await news.click();
  await expect(luis.page).toHaveURL(/\/games\/hades$/);
  await expect(luis.page.getByText(`Player ${ana} recommends it to you`)).toBeVisible();
  await audit(luis.page);

  // Said until they play it, and then the other one hears.
  await luis.page.getByRole("button", { name: "Playing", exact: true }).click();
  await expect(luis.page.getByText(`Player ${ana} recommends it to you`)).toBeHidden();
  expect((await everyHour(page)).status()).toBe(200);
  await page.goto("/notifications");
  await expect(page.getByText(`${luis.name} gave Hades a go, as you recommended`)).toBeVisible();
  await luis.page.context().close();
});

test("telling a friend about the game they're missing", async ({ browser, page }) => {
  const ana = await signUp(page, "ana");
  const luis = await follower(browser, ana);
  await haveGames(ana, { valheim: "playing", "stardew-valley": "finished" });
  await haveGames(luis.handle, { valheim: "finished", "portal-2": "finished" });

  await page.goto(`/together/${luis.handle}`);
  // Only what they're missing: they know the other one already.
  const tell = page.getByRole("button", { name: `Tell ${luis.name}` });
  await expect(tell).toHaveCount(1);
  await tell.click();
  const dialog = page.getByRole("dialog", { name: "Recommend Stardew Valley" });
  await expect(dialog.getByLabel(luis.name)).toBeChecked();
  await expect(dialog.getByLabel("Let's play it together")).toBeChecked();
  await dialog.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(`Recommended to ${luis.name}.`)).toBeVisible();
  await luis.page.goto("/games/stardew-valley");
  await expect(luis.page.getByText("“Let's play it together”")).toBeVisible();
  await luis.page.context().close();
});

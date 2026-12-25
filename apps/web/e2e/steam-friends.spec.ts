import { type Browser, expect, type Page, test } from "@playwright/test";
import { connectSteam } from "./database";
import { audit, giveSteamKey, signUp } from "./helpers";

const section = (page: Page) => page.locator("#steam-friends");

async function playerOnSteam(browser: Browser, prefix: string, steamId: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const handle = await signUp(page, prefix);
  await connectSteam(handle, steamId);
  await giveSteamKey(page);
  return { context, page, handle };
}

test("Steam friends who both look for theirs find each other", async ({ browser, page }) => {
  test.slow();
  // Without Steam connected there's only the way to do it.
  const ana = await signUp(page, "steamana");
  await page.goto("/people");
  await expect(
    section(page).getByRole("link", { name: "Connect your Steam account" }),
  ).toBeVisible();

  // The first to look finds nobody. e2e/fake-steam.cjs says who's whose friend.
  const group = `${Date.now()}`;
  await connectSteam(ana, `${group}1`);
  await giveSteamKey(page);
  await page.getByRole("link", { name: "Find your Steam friends on memcard" }).click();
  await expect(page).toHaveURL(/\/people#steam-friends$/);
  await section(page).getByRole("button", { name: "Find my Steam friends" }).click();
  await expect(
    section(page).getByText("None of your Steam friends has looked here yet."),
  ).toBeVisible();
  await expect(section(page).getByRole("button", { name: "Share my profile" })).toBeVisible();

  // A friend who comes later finds her, and follows her.
  const luis = await playerOnSteam(browser, "steamluis", `${group}2`);
  await luis.page.goto("/people");
  await section(luis.page).getByRole("button", { name: "Find my Steam friends" }).click();
  await expect(section(luis.page).getByText("One of your Steam friends is here")).toBeVisible();
  await expect(section(luis.page).getByText(`On Steam: Steam ${ana}`)).toBeVisible();
  await audit(luis.page);
  const follow = section(luis.page).getByRole("button", { name: "Follow", exact: true });
  await follow.click();
  await expect(section(luis.page).getByRole("button", { name: "Following" })).toBeEnabled();

  // She hears about it, and finds him now.
  await page.goto("/notifications");
  await expect(
    page.getByRole("link", { name: `Player ${luis.handle}, a friend of yours on Steam` }),
  ).toBeVisible();
  await page.goto("/people");
  await section(page).getByRole("button", { name: "Look again" }).click();
  await expect(section(page).getByRole("link", { name: `Player ${luis.handle}` })).toBeVisible();

  // Until she'd rather not be found.
  await section(page).getByRole("button", { name: "Stop" }).click();
  await expect(section(page).getByRole("button", { name: "Find my Steam friends" })).toBeVisible();
  await section(luis.page).getByRole("button", { name: "Look again" }).click();
  await expect(
    section(luis.page).getByText("None of your Steam friends has looked here yet."),
  ).toBeVisible();
  await luis.context.close();
});

test("a private list of friends says how to change it", async ({ browser }) => {
  const { context, page } = await playerOnSteam(browser, "steampriv", `${Date.now()}9`);
  await page.goto("/people");
  await section(page).getByRole("button", { name: "Find my Steam friends" }).click();
  await expect(section(page).getByText("Your list of friends is private on Steam")).toBeVisible();
  await audit(page);
  await context.close();
});

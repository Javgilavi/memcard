import { expect, test } from "@playwright/test";
import { connectSteam } from "./database";
import { audit, giveSteamKey, settle, signUp } from "./helpers";

/** A SteamID of their own; what the server's stand-in for Steam says depends on its last digit. */
const steamId = (last: number) =>
  `7656${Date.now().toString().slice(-8)}${Math.floor(Math.random() * 1e4)
    .toString()
    .padStart(4, "0")}${last}`;

test("a Steam wishlist comes here when you ask, and stops when you say", async ({ page }) => {
  const main = page.getByRole("main");
  const handle = await signUp(page, "wishes");
  // Without Steam, an empty wishlist says that it can come from there.
  const wishlist = `/u/${handle}/queue?status=wishlist`;
  await page.goto(wishlist);
  await expect(main).toContainText("Is it on Steam? Connect your account to bring it here.");
  await audit(page);

  await connectSteam(handle, steamId(5));
  await giveSteamKey(page, "Synced: 0 games");
  await page.goto(wishlist);
  await expect(main).toContainText("Bring your Steam wishlist too");
  await audit(page);
  await main.getByRole("button", { name: "Bring my Steam wishlist" }).click();
  await expect(page.getByRole("status").filter({ hasText: "2 games added" })).toContainText(
    "2 games added to your wishlist. 1 isn't in our catalogue.",
  );
  // The last one they wished for there comes first, and the offer has done its job.
  await expect(main.getByRole("listitem").filter({ hasText: "Celeste" })).toBeVisible();
  await expect(main.locator('ul a[href^="/games/"]').first()).toHaveAttribute(
    "href",
    "/games/celeste",
  );
  await expect(main.getByRole("button", { name: "Bring my Steam wishlist" })).toHaveCount(0);
  // The tab has a count now, and its mark has grown with it.
  const tab = main.getByRole("link", { name: "Wishlist 2", exact: true });
  const mark = tab.locator("xpath=preceding-sibling::span");
  const width = async (of: typeof tab) => Math.round((await of.boundingBox())?.width ?? 0);
  await expect.poll(async () => (await width(mark)) - (await width(tab))).toBe(0);
  await audit(page);

  await page.goto("/settings/connections");
  await expect(main).toContainText("Your Steam wishlist comes here too");
  await settle(page);
  await audit(page);
  await main.getByRole("button", { name: "Stop bringing my wishlist" }).click();
  await expect(main.getByRole("button", { name: "Bring my Steam wishlist" })).toBeVisible();
  await page.goto(wishlist);
  await expect(main.getByRole("listitem").filter({ hasText: "Hades" })).toBeVisible();
});

test("a wishlist that's empty or private says so", async ({ page }) => {
  const handle = await signUp(page, "nowishes");
  await connectSteam(handle, steamId(4));
  await giveSteamKey(page, "Synced: 0 games");
  await page.getByRole("button", { name: "Bring my Steam wishlist" }).click();
  await expect(page.getByText("Steam shows nothing on your wishlist.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Bring my Steam wishlist" })).toBeVisible();
});

import { expect, test } from "@playwright/test";
import { haveGames, salesCheckedLongAgo } from "./database";
import { audit, runHourlyJob, signUp } from "./helpers";

// Prices come from fake-steam.cjs: Hades is 75% off and Celeste 80%, for ten days more.
test.use({ locale: "es-ES" });

const until = new Date(Date.now() + 10 * 86_400_000).toLocaleDateString("en-GB", {
  timeZone: "UTC",
  day: "numeric",
  month: "long",
});

const price = `5,00€ instead of 20,00€, until ${until}`;

test("your wishlist says what's on sale on Steam, once you ask", async ({ page, browser }) => {
  const handle = await signUp(page, "sales");
  await haveGames(handle, { hades: "wishlist", celeste: "wishlist", "portal-2": "wishlist" });
  const main = page.getByRole("main");
  const wishlist = `/u/${handle}/queue?status=wishlist`;
  await page.goto(wishlist);
  await expect(main).toContainText("Is any of these on sale on Steam?");
  // Where they probably are, by their browser. Nothing is kept until they say yes.
  await expect(main).toContainText("Prices: Spain.");
  await audit(page);

  await main.getByRole("button", { name: "Look for sales" }).click();
  await expect(page.getByText("2 games on your wishlist are on sale right now.")).toBeVisible();
  await expect(main).toContainText(`2 of these are on sale on Steam until ${until}.`);
  const cards = main.getByRole("listitem").filter({ has: page.locator(".game-card") });
  await expect(cards).toHaveCount(3);
  const hades = cards.filter({ has: page.getByTitle("Hades", { exact: true }) });
  await expect(hades).toContainText(`75% off: ${price}`);
  await audit(page);

  await main.getByRole("link", { name: "See them" }).click();
  await expect(main).toContainText(`On sale on Steam until ${until}, the most off first.`);
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText("80% off");
  await audit(page);
  await main.getByRole("link", { name: "See the whole wishlist" }).click();
  await expect(cards).toHaveCount(3);

  // What they see already isn't news.
  await page.goto("/notifications");
  await expect(main.getByText("on your wishlist are on sale")).toBeVisible();
  await expect(page.getByRole("link", { name: "Notifications", exact: true })).toBeVisible();

  // Its page says it too, over the stores. Nobody else sees any of it.
  await page.goto("/games/hades");
  await expect(main).toContainText(`on Steam until ${until}`);
  await expect(main).toContainText("75% off");
  await audit(page);
  const visitor = await browser.newPage({ locale: "es-ES" });
  for (const path of [wishlist, "/games/hades"]) {
    await visitor.goto(path);
    await expect(visitor.getByRole("main")).toContainText("Hades");
    await expect(visitor.getByRole("main")).not.toContainText("5,00€");
    await expect(visitor.getByRole("main")).not.toContainText("on sale on Steam");
  }
  await visitor.close();
});

test("a sale that starts is told once, all of the day's in one", async ({ page }) => {
  const handle = await signUp(page, "sales");
  await haveGames(handle, { "portal-2": "wishlist" });
  const main = page.getByRole("main");
  await page.goto(`/u/${handle}/queue?status=wishlist`);
  await main.getByRole("button", { name: "Look for sales" }).click();
  await expect(main).toContainText("Nothing here is on sale on Steam today.");
  await audit(page);

  // A new wish is looked up within the hour.
  await haveGames(handle, { hades: "wishlist" });
  await runHourlyJob(page.request);
  await page.goto("/notifications");
  const one = main.getByRole("link", { name: "Hades is 75% off on Steam" });
  await expect(one).toBeVisible();
  await expect(main).toContainText(price);
  await audit(page);
  await one.click();
  await expect(page).toHaveURL(/\/games\/hades$/);

  // Another one after that: only that one is news.
  await haveGames(handle, { celeste: "wishlist" });
  await runHourlyJob(page.request);
  await page.goto("/notifications");
  await expect(main.getByRole("listitem")).toHaveCount(2);
  await expect(main.getByRole("link", { name: "Celeste is 80% off on Steam" })).toBeVisible();
  await salesCheckedLongAgo(handle);
  await runHourlyJob(page.request);
  await page.reload();
  await expect(main.getByRole("listitem")).toHaveCount(2);
});

test("several at once are one notification, which leads to them", async ({ page }) => {
  const handle = await signUp(page, "sales");
  const main = page.getByRole("main");
  await page.goto("/settings/notifications#sales");
  const section = page.locator("#sales");
  await section.getByRole("button", { name: "Turn on" }).click();
  await expect(section).toContainText("On. Prices: Spain.");
  await haveGames(handle, { hades: "wishlist", celeste: "wishlist", "portal-2": "wishlist" });
  await runHourlyJob(page.request);
  await page.goto("/notifications");
  await expect(main).toContainText("Celeste −80%, Hades −75% on Steam");
  await main
    .getByRole("link", { name: "Celeste and 1 more game on your wishlist are on sale" })
    .click();
  await expect(page).toHaveURL(/status=wishlist&sale=1$/);
  await expect(main).toContainText("the most off first");
});

test("Settings chooses the country, and turns it off", async ({ page }) => {
  const handle = await signUp(page, "sales");
  await haveGames(handle, { hades: "wishlist" });
  await page.goto("/settings/notifications#sales");
  const section = page.locator("#sales");
  await expect(section).toContainText("Off.");
  await expect(section.getByLabel("Country")).toHaveValue("ES");
  await audit(page);
  await section.getByLabel("Country").selectOption({ label: "Japan" });
  await section.getByRole("button", { name: "Turn on" }).click();
  await expect(section).toContainText("On. Prices: Japan.");
  await expect(section.getByRole("status")).toHaveText(
    "1 game on your wishlist is on sale right now.",
  );
  await expect(section.getByLabel("Country")).toHaveValue("JP");
  await audit(page);

  await page.goto("/games/hades");
  await expect(page.getByRole("main")).toContainText("¥ 5.00 instead of ¥ 20.00");
  await page.goto("/settings/notifications#sales");
  await section.getByLabel("Country").selectOption({ label: "United States" });
  await section.getByRole("button", { name: "Change country" }).click();
  await expect(section).toContainText("On. Prices: United States.");
  await page.goto("/games/hades");
  await expect(page.getByRole("main")).toContainText("$5.00 instead of $20.00");

  await page.goto("/settings/notifications#sales");
  await section.getByRole("button", { name: "Turn off" }).click();
  await expect(section).toContainText("Off.");
  await page.goto("/games/hades");
  await expect(page.getByRole("main")).not.toContainText("$5.00");
  await page.goto(`/u/${handle}/queue?status=wishlist`);
  await expect(page.getByRole("main")).toContainText("Is any of these on sale on Steam?");
});

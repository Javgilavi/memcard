import { expect, type Page, test } from "@playwright/test";
import { audit, openGame, signUp } from "./helpers";

/** Starts a shelf from Hades' page, and returns its address. */
async function shelfWithHades(page: Page, name: string, { secret = false } = {}) {
  await openGame(page, "hades", "Hades");
  await page.locator("summary", { hasText: "Add to a shelf" }).click();
  await page.getByRole("link", { name: "New shelf with Hades" }).click();
  await page.getByLabel("Name").fill(name);
  if (secret) await page.getByLabel("Private: only you can see it").check();
  await page.getByRole("button", { name: "Create shelf" }).click();
  await page.getByRole("link", { name: "Done" }).click();
  await page.waitForURL(/\/shelves\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
  return new URL(page.url()).pathname;
}

test("a ranked shelf: started from a game, ordered, noted, shared and deleted", async ({
  page,
}) => {
  test.slow(); // A shelf's whole life, with four accessibility checks.
  const handle = await signUp(page, "lister");

  // Start a shelf from a game's page.
  await openGame(page, "hades", "Hades");
  await page.locator("summary", { hasText: "Add to a shelf" }).click();
  await expect(page.getByText("You have no shelves yet.")).toBeVisible();
  await page.getByRole("link", { name: "New shelf with Hades" }).click();
  await page.getByLabel("Name").fill("Roguelikes, ranked");
  await page.getByLabel("Description").fill("The runs that stuck with me.");
  await page.getByLabel("Ranked: number the games in order").check();
  await page.getByRole("button", { name: "Create shelf" }).click();

  // The editor: Hades is on it; add another and move it to the top.
  await expect(page.getByRole("heading", { name: "Edit Roguelikes, ranked" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Games (1 of 100)" })).toBeVisible();
  await page.getByLabel("Search the catalogue").fill("celeste");
  await page.getByRole("main").getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("button", { name: "Add Celeste to the shelf" }).click();
  await expect(page.getByRole("heading", { name: "Games (2 of 100)" })).toBeVisible();
  await page.getByRole("button", { name: "Move Celeste up" }).click();
  await expect(page.getByRole("button", { name: "Move Celeste up" })).toBeDisabled();
  await page.getByText("Note", { exact: true }).first().click();
  await page.getByLabel("Note for Celeste").fill("Hard, kind, and about climbing anyway.");
  await page.getByRole("button", { name: "Save note" }).first().click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await audit(page);

  // The shelf itself, numbered, with the note, for anyone.
  await page.getByRole("link", { name: "Done" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Roguelikes, ranked" })).toBeVisible();
  const items = page.locator("article ol > li");
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText("Celeste");
  await expect(items.first()).toContainText("Hard, kind, and about climbing anyway.");
  await expect(items.nth(1)).toContainText("Hades");
  await expect(page.getByRole("button", { name: "Share shelf" })).toBeVisible();
  await audit(page);

  // Back on the game's page: the shelf holds it, and it's featured.
  await openGame(page, "hades", "Hades");
  await page.locator("summary", { hasText: "Add to a shelf" }).click();
  const toggle = page.getByRole("button", { name: "Roguelikes, ranked" });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  // Featured beside the game (other runs' shelves may be there too: find this player's).
  await expect(page.locator(`aside a[href^="/u/${handle}/shelves/"]`)).toHaveText(
    "Roguelikes, ranked",
  );
  await audit(page);

  // Taking it off from there.
  await toggle.click();
  await expect(page.getByRole("button", { name: "Roguelikes, ranked" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );

  // The profile's Shelves tab, then deleting the shelf.
  await page.goto(`/u/${handle}/shelves`);
  const card = page.getByRole("link", { name: /Roguelikes, ranked/ });
  await expect(card).toContainText("1 game");
  await audit(page);
  await card.click();
  await page.getByRole("link", { name: "Edit shelf" }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete shelf" }).click();
  await expect(page).toHaveURL(new RegExp(`/u/${handle}/shelves$`));
  await expect(page.getByText("No shelves yet.")).toBeVisible();
});

test("someone else's shelf is read-only", async ({ page }) => {
  const owner = await signUp(page, "owner");
  await page.goto(`/u/${owner}/shelves`);
  await page.getByLabel("Name").fill("Couch co-op");
  await page.getByRole("button", { name: "Create shelf" }).click();
  await expect(page.getByRole("heading", { name: "Edit Couch co-op" })).toBeVisible();
  const editUrl = page.url();
  const listUrl = editUrl.replace(/\/edit$/, "");

  await page.context().clearCookies();
  await signUp(page, "visitor");
  await page.goto(listUrl);
  await expect(page.getByRole("heading", { level: 1, name: "Couch co-op" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit shelf" })).toHaveCount(0);
  await expect(page.getByText("Nothing on this shelf yet.")).toBeVisible();
  const response = await page.goto(editUrl);
  expect(response?.status()).toBe(404);
});

test("shelves can be found by name or game, and by whom you follow", async ({ page, browser }) => {
  test.slow(); // Its owner, a visitor and someone who follows them.
  const owner = await signUp(page, "finder");
  const name = `Escapes by ${owner}`;
  const address = await shelfWithHades(page, name);

  // Anyone finds it from Browse, without an account.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/games");
  await visitor.getByRole("navigation", { name: "Browse" }).getByText("Shelves").click();
  await expect(visitor).toHaveURL(/\/shelves$/);
  await expect(visitor.getByRole("heading", { level: 1, name: "Shelves" })).toBeVisible();
  // Visitors follow nobody.
  await expect(visitor.getByRole("link", { name: "Following" })).toHaveCount(0);
  await visitor.getByRole("link", { name: "Recent" }).click();
  await expect(visitor).toHaveURL(/sort=recent/);
  const card = visitor.getByRole("main").getByRole("link", { name: new RegExp(name) });
  await expect(card).toContainText(`by Player ${owner}`);
  await audit(visitor);

  const search = visitor.getByRole("searchbox", { name: "Search shelves by name or game" });
  await search.fill(owner.toUpperCase());
  await search.press("Enter");
  await expect(visitor.getByText(/Shelves that match/)).toBeVisible();
  await expect(card).toHaveCount(1);
  await search.fill("no shelf is called this");
  await search.press("Enter");
  await expect(visitor.getByText("No shelves match “no shelf is called this”")).toBeVisible();
  await visitor.getByRole("link", { name: "Show all shelves" }).click();
  await expect(visitor).toHaveURL(/\/shelves$/);
  await visitor.goto(`/shelves?sort=recent&q=${owner}`);
  await card.click();
  await expect(visitor).toHaveURL(new RegExp(`${address}$`));
  await visitor.context().close();

  // Someone who follows its owner finds it under Following, and on Home.
  const fan = await (await browser.newContext()).newPage();
  await signUp(fan, "shelffan");
  await fan.goto("/shelves?sort=following");
  await expect(fan.getByText("Nobody you follow has a shelf yet")).toBeVisible();
  await audit(fan);
  await fan.goto(`/u/${owner}`);
  await fan.getByRole("button", { name: /^Follow/ }).click();
  // The button changes at once; this message comes when it's saved.
  await expect(fan.getByText(`You're following Player ${owner}`)).toBeVisible();
  await fan.goto("/shelves?sort=following");
  await expect(fan.getByRole("main").getByRole("link", { name: new RegExp(name) })).toBeVisible();
  await fan.goto("/");
  const home = fan.locator("section", {
    has: fan.getByRole("heading", { name: "Shelves people made" }),
  });
  await expect(home.getByRole("link", { name: new RegExp(name) })).toBeVisible();
  await home.getByRole("link", { name: "See all" }).click();
  await expect(fan).toHaveURL(/\/shelves$/);
  await fan.getByRole("link", { name: "New shelf" }).click();
  await expect(fan.getByLabel("Name")).toBeVisible();
  await fan.context().close();
});

test("a shared shelf opens on the shelf itself, and leads to its owner and their others", async ({
  page,
  browser,
}) => {
  test.slow(); // Its owner, a visitor and someone who joins to follow them.
  const owner = await signUp(page, "sharer");
  await shelfWithHades(page, "To replay");
  const address = await shelfWithHades(page, "Best with friends");

  // Whoever gets the link sees the shelf first, and how to have their own.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(address);
  const title = visitor.getByRole("heading", { level: 1, name: "Best with friends" });
  expect((await title.boundingBox())?.y).toBeLessThan(300);
  await expect(visitor.getByRole("link", { name: "Create your free card" })).toBeVisible();
  await audit(visitor);
  await visitor.getByRole("link", { name: /To replay/ }).click();
  await expect(visitor.getByRole("heading", { level: 1, name: "To replay" })).toBeVisible();
  await visitor.getByRole("link", { name: `Player ${owner} @${owner}` }).click();
  await expect(visitor).toHaveURL(new RegExp(`/u/${owner}$`));
  await visitor.context().close();

  // Someone with an account can follow its owner from there.
  const fan = await (await browser.newContext()).newPage();
  await signUp(fan, "sharefan");
  await fan.goto(address);
  await fan.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(fan.getByText(`You're following Player ${owner}`)).toBeVisible();
  await expect(fan.getByRole("link", { name: "Create your free card" })).toHaveCount(0);
  await fan.context().close();
});

test("a private shelf is its owner's alone until it's shared", async ({ page, request }) => {
  const owner = await signUp(page, "secret");
  const name = `Presents by ${owner}`;
  const address = await shelfWithHades(page, name, { secret: true });
  await expect(page.getByText("Only you can see this shelf.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Share shelf" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /Comments/ })).toHaveCount(0);
  await audit(page);
  await page.goto(`/u/${owner}/shelves`);
  await expect(page.getByRole("link", { name: new RegExp(name) })).toContainText("Only you");

  // Nobody else finds it: not by its address or picture, nor where shelves are listed.
  expect((await request.get(address)).status()).toBe(404);
  expect((await request.get(`${address}/opengraph-image`)).status()).toBe(404);
  const listings = [`/u/${owner}/shelves`, "/games/hades", `/shelves?sort=recent&q=${owner}`];
  for (const path of listings)
    expect(await (await request.get(path)).text(), path).not.toContain(address);

  // Shared from the editor, everyone does.
  await page.goto(`${address}/edit`);
  await page.getByLabel("Private: only you can see it").uncheck();
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  expect((await request.get(address)).status()).toBe(200);
  // Made private again, its picture leaves the CDN by this tag (lib/visitor-copies.ts).
  const picture = await request.get(`${address}/opengraph-image`);
  expect(picture.headers()["vercel-cache-tag"]).toBe("player-cards");
  for (const path of listings)
    expect(await (await request.get(path)).text(), path).toContain(address);
});

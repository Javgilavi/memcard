import { expect, test } from "@playwright/test";
import { audit, openGame, signUp } from "./helpers";

test("a ranked shelf: started from a game, ordered, noted, shared and deleted", async ({
  page,
}) => {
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
  await expect(page.getByRole("heading", { level: 2, name: "Roguelikes, ranked" })).toBeVisible();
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
  await expect(page.getByRole("heading", { level: 2, name: "Couch co-op" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit shelf" })).toHaveCount(0);
  await expect(page.getByText("Nothing on this shelf yet.")).toBeVisible();
  const response = await page.goto(editUrl);
  expect(response?.status()).toBe(404);
});

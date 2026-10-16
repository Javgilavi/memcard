import { expect, type Page, test } from "@playwright/test";
import { audit, signUp } from "./helpers";

const csv = [
  "Name,Platform,Status,My Rating,Date Completed",
  "Hades,PC,Completed,5,2024-02-03",
  "Celest,Switch,Completed,4,",
  "My Favourite Bug Game,Switch,Completed,5,2023-11-20",
  "Definitely Not A Real Game,PC,Completed,3,",
].join("\n");

async function readFile(page: Page) {
  await page.goto("/settings/import");
  await page.getByLabel("CSV file").setInputFiles({
    name: "games.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await page.getByRole("button", { name: "Find my games" }).click();
}

const progress = (page: Page, text: string) =>
  expect(page.getByRole("status").filter({ hasText: text })).toBeAttached();

test("games the import can't find are picked by hand or skipped", async ({ page }) => {
  const handle = await signUp(page, "resolver");
  await readFile(page);
  await progress(page, "2 matched, 0 picked by hand, 0 skipped, 2 still without a game");
  await expect(page.getByRole("button", { name: "Import 2 games" })).toBeVisible();

  // Picked with the keyboard only, as in the header search.
  const search = page.getByRole("combobox", { name: "Find the game for “My Favourite Bug Game”" });
  await search.fill("Hollow Knight");
  await expect(page.getByRole("option", { name: /Hollow Knight/ }).first()).toBeVisible();
  await audit(page);
  await search.press("ArrowDown");
  await search.press("Enter");
  const picked = page.getByRole("checkbox", { name: /^Hollow Knight \(2017\)/ });
  await expect(picked).toBeChecked();
  await expect(picked).toBeFocused();
  await expect(page.getByText("Picked by hand for “My Favourite Bug Game”.")).toBeVisible();

  // The other one is skipped, then picked after all, then skipped for good.
  await page.getByRole("button", { name: "Skip “Definitely Not A Real Game”" }).click();
  await expect(page.getByText("Skipped: it won't be imported.")).toBeVisible();
  await page
    .getByRole("button", { name: "Pick a game for “Definitely Not A Real Game” after all" })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Find the game for “Definitely Not A Real Game”" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Skip “Definitely Not A Real Game”" }).click();

  // The close match can be swapped for the right game too.
  await page.getByRole("button", { name: "Pick another game for “Celest”" }).click();
  const celest = page.getByRole("combobox", { name: "Find the game for “Celest”" });
  await expect(celest).toBeFocused();
  await celest.fill("Celeste");
  await page
    .getByRole("option", { name: /^Celeste/ })
    .first()
    .click();
  await expect(page.getByText("Picked by hand for “Celest”.")).toBeVisible();

  await progress(page, "1 matched, 2 picked by hand, 1 skipped, 0 still without a game");
  await audit(page);

  await page.getByRole("button", { name: "Import 3 games" }).click();
  await expect(page.getByText("Done: 3 added to your diary and 0 to your lists.")).toBeVisible();
  await expect(page.getByText("2 of them were games you picked by hand.")).toBeVisible();
  await expect(page.getByText("Left out: 1 (skipped, or no game picked).")).toBeVisible();
  await audit(page);

  await page.getByRole("link", { name: "Open your diary" }).click();
  await expect(page).toHaveURL(new RegExp(`/u/${handle}/diary`));
  await expect(page.getByText("Hollow Knight").first()).toBeVisible();

  // Picking a game they now have says it stays as it is, and leaves it unticked.
  await readFile(page);
  await page
    .getByRole("combobox", { name: "Find the game for “My Favourite Bug Game”" })
    .fill("Hollow Knight");
  await page
    .getByRole("option", { name: /Hollow Knight/ })
    .first()
    .click();
  await expect(page.getByRole("checkbox", { name: /^Hollow Knight \(2017\)/ })).not.toBeChecked();
});

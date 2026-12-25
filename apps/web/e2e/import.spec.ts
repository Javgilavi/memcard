import { expect, test } from "@playwright/test";
import { audit, signUp } from "./helpers";

test("import a games list from a CSV, checking what was found first", async ({ page }) => {
  const handle = await signUp(page, "importer");
  await page.goto("/settings/connections");
  await page.getByRole("link", { name: "Import a CSV file" }).click();
  await expect(page.getByRole("heading", { name: "Import your games" })).toBeVisible();

  const csv = [
    "Name,Platform,Status,My Rating,Date Completed,Notes",
    'Hades,PC,Completed,5,2024-02-03,"Every run, different."',
    "Celest,Switch,Completed,4,,",
    "Tunic,PC,Backlog,,,",
    "Definitely Not A Real Game,PC,Completed,3,,",
  ].join("\n");
  await page.getByLabel("CSV file").setInputFiles({
    name: "my-games.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await page.getByRole("button", { name: "Find my games" }).click();

  await expect(
    page.getByRole("status").filter({ hasText: "3 matched, 0 picked by hand" }),
  ).toBeAttached();
  // A close match asks to be checked; untick it.
  await expect(page.getByText("Close match for “Celest”")).toBeVisible();
  await page.getByRole("checkbox", { name: /^Celeste/ }).uncheck();
  await expect(page.getByRole("heading", { name: "Not found (1)" })).toBeVisible();
  await expect(page.getByText("Definitely Not A Real Game")).toBeVisible();
  await audit(page);

  // Fixing a title and reading the same file again starts a fresh preview.
  await page.getByLabel("CSV file").setInputFiles({
    name: "my-games.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv.replace("Celest,", "Celeste,")),
  });
  await page.getByRole("button", { name: "Find my games" }).click();
  await expect(page.getByRole("checkbox", { name: /^Celeste/ })).toBeChecked();
  await page.getByRole("checkbox", { name: /^Celeste/ }).uncheck();

  await page.getByRole("button", { name: "Import 2 games" }).click();
  await expect(page.getByText("Done: 1 added to your diary and 1 to your lists.")).toBeVisible();

  await page.getByRole("link", { name: "Open your diary" }).click();
  await expect(page).toHaveURL(new RegExp(`/u/${handle}/diary`));
  await expect(page.getByText("Hades").first()).toBeVisible();

  // Importing the same file again leaves everything as it is.
  await page.goto("/settings/import");
  await page.getByLabel("CSV file").setInputFiles({
    name: "my-games.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await page.getByRole("button", { name: "Find my games" }).click();
  await expect(page.getByText("Already in your games: it stays as it is.").first()).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /^Hades/ })).not.toBeChecked();
});

test("a file without a title column is explained, not imported", async ({ page }) => {
  await signUp(page, "badfile");
  await page.goto("/settings/import");
  await page.getByLabel("CSV file").setInputFiles({
    name: "scores.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Platform,Score\nPC,8"),
  });
  await page.getByRole("button", { name: "Find my games" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "No title column" })).toBeVisible();
});

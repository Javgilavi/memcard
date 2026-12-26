import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test("log a session in a few taps, then again from Home", async ({ page }) => {
  await signUp(page, "qlog");

  // The Log button: the raised tab on phones, the header button on desktop.
  await page.locator('a[href="/log"]:visible').first().click();
  await expect(page.getByRole("heading", { name: "What did you play?" })).toBeVisible();
  await page.getByRole("combobox", { name: "Log another game" }).fill("hollow knight");
  await page
    .getByRole("option", { name: /Hollow Knight/ })
    .first()
    .click();
  await expect(page.getByText("A session of Hollow Knight")).toBeVisible();
  await page.getByRole("button", { name: "2h", exact: true }).click();
  await page.getByLabel("Note").fill("Got the mantis claw");
  await page.getByRole("button", { name: "Save session" }).click();
  await expect(page.getByText("Session saved")).toBeVisible();

  // It started a playthrough, with the session on it.
  await page.getByRole("link", { name: "See the playthrough" }).click();
  await expect(page.getByText("Got the mantis claw")).toBeVisible();
  await expect(page.getByText("2h", { exact: true })).toBeVisible();

  // Home now lists it as in progress, one tap from the next session.
  await page.goto("/");
  await page.getByRole("link", { name: "+ Session" }).first().click();
  await expect(page.getByText("A session of Hollow Knight")).toBeVisible();
  await expect(page.getByRole("button", { name: /Hollow Knight/, pressed: true })).toBeVisible();
});

test("a length of your own stays for the next session, and the note doesn't", async ({ page }) => {
  await signUp(page, "qown");
  await page.goto("/log");
  await page.getByRole("combobox", { name: "Log another game" }).fill("hades");
  await page.getByRole("option", { name: /Hades/ }).first().click();
  // It starts from the length that was chosen: what the field says is what gets saved.
  await page.getByRole("button", { name: "Other", exact: true }).click();
  const hours = page.getByLabel("Hours played");
  await expect(hours).toHaveValue("1");
  await hours.fill("1.25");
  for (const note of ["First escape attempt", "Second one"]) {
    await page.getByLabel("Note").fill(note);
    await page.getByRole("button", { name: "Save session" }).click();
    await expect(page.getByLabel("Note")).toHaveValue("");
    await expect(hours).toHaveValue("1.25");
  }
  await page.getByRole("link", { name: "See the playthrough" }).click();
  await expect(page.getByText("Second one")).toBeVisible();
  await expect(page.getByText("1h 15m", { exact: true })).toHaveCount(2);
});

test("the daily banner hides once closed for the day", async ({ page }) => {
  await signUp(page, "dban");
  await page.goto("/");
  const banner = page.getByRole("region", { name: "Daily" });
  await expect(banner).toBeVisible();
  // The browser remembers it: no request, so nothing for a quick reload to cut short.
  const posts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") posts.push(request.url());
  });
  await banner.getByRole("button", { name: "Hide for today" }).click();
  await expect(banner).toBeHidden();
  await page.reload();
  await expect(page.getByRole("region", { name: "First steps" })).toBeVisible();
  await expect(banner).toBeHidden();
  expect(posts).toEqual([]);

  // Nor does it come back with the browser's Back button.
  await page.getByRole("navigation").getByRole("link", { name: "Browse" }).first().click();
  await expect(page).toHaveURL(/\/games$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(banner).toBeHidden();
});

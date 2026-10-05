import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test("daily puzzle requires sign-in and keeps an attempt after reload", async ({ page }) => {
  await page.goto("/daily");
  await expect(page).toHaveURL(/\/sign-in\?next=/);

  await signUp(page, "daily");
  await page.goto("/daily");
  await expect(page.getByRole("heading", { name: "Daily games" })).toBeVisible();
  await expect(page.getByText("0 of 6 attempts used")).toBeVisible();

  const isWord = await page
    .getByRole("heading", { name: "Guess the five-letter gaming word" })
    .isVisible();
  await page.getByLabel("Your guess").fill(isWord ? "ZZZZZ" : "Definitely Not The Answer");
  await page.getByRole("button", { name: "Guess", exact: true }).click();
  await expect(page.getByText("1 of 6 attempts used")).toBeVisible();

  await page.reload();
  await expect(page.getByText("1 of 6 attempts used")).toBeVisible();
});

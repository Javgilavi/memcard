import { expect, test } from "@playwright/test";
import { audit, signUp } from "./helpers";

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
  await expect(page.getByRole("heading", { name: "Your friends today" })).toBeVisible();

  if (isWord) {
    // Tried letters keep their colour on the keyboard, and its keys type the next guess.
    const keyboard = page.getByRole("group", { name: "Letters you've tried" });
    await expect(keyboard.getByRole("button", { name: "Z, not in the word" })).toBeVisible();
    for (const letter of "QUIRK")
      await keyboard.getByRole("button", { name: letter, exact: true }).click();
    await expect(page.getByLabel("Your guess")).toHaveValue("QUIRK");
    await keyboard.getByRole("button", { name: "Delete a letter" }).click();
    await expect(page.getByLabel("Your guess")).toHaveValue("QUIR");
  }
  await audit(page);
});

import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test("sign-in and sign-up say what went wrong, and passwords can be shown", async ({ page }) => {
  const handle = await signUp(page, "authmsg");
  await page.context().clearCookies();

  // The same email again: told so, with the way back in.
  await page.goto("/sign-up");
  await page.getByLabel("Display name").fill("Someone");
  await page.getByLabel("Handle").fill(`${handle.slice(0, 15)}x2`);
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("There's already an account with this email.")).toBeVisible();
  await page.getByRole("link", { name: "Sign in instead" }).click();
  await expect(page).toHaveURL(/\/sign-in/);

  // A wrong password: said plainly.
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Wrong email or password.")).toBeVisible();

  // The eye shows what was typed, and hides it again.
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(password).toHaveValue("not-the-password");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(password).toHaveAttribute("type", "password");
});

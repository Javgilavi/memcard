import { test } from "@playwright/test";
import { audit, signUp } from "./helpers";

test.describe("accessibility", () => {
  test("public pages", async ({ page }) => {
    for (const path of ["/", "/games", "/games/hades", "/search?q=zelda", "/sign-in"]) {
      await page.goto(path);
      await audit(page);
    }
  });

  test("public pages in the dark theme", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    for (const path of ["/", "/games", "/games/hades"]) {
      await page.goto(path);
      await audit(page);
    }
  });

  test("signed-in pages", async ({ page }) => {
    const handle = await signUp(page, "a11y");
    for (const path of ["/", `/u/${handle}`, `/u/${handle}/stats`, "/settings", "/notifications"]) {
      await page.goto(path);
      await audit(page);
    }
  });
});

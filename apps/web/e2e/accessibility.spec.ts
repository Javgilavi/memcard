import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signUp } from "./helpers";

/**
 * Automated accessibility audit (WCAG 2.2 A/AA rules from axe-core). It can't
 * catch everything — keyboard flow and wording still need a human — but it
 * stops regressions like unlabeled inputs, missing alt text or low contrast.
 */
async function audit(page: Page) {
  // Let entrance animations finish so contrast is measured on final colours.
  await page.waitForTimeout(400);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const serious = results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map(
      (v) =>
        `${v.id} (${v.impact}): ${v.help} — ${v.nodes
          .map((n) => n.target.join(" "))
          .slice(0, 3)
          .join(", ")}`,
    );
  expect(serious, serious.join("\n")).toEqual([]);
}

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
    for (const path of ["/", `/u/${handle}`, `/u/${handle}/stats`, "/settings"]) {
      await page.goto(path);
      await audit(page);
    }
  });
});

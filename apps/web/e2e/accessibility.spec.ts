import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { signUp } from "./helpers";

/**
 * Automated accessibility audit (WCAG 2.2 A/AA rules from axe-core). It can't
 * catch everything — keyboard flow and wording still need a human — but it
 * stops regressions like unlabeled inputs, missing alt text or low contrast.
 */
async function audit(page: Page) {
  // Let entrance animations (staggered list rises, page fades) finish so
  // contrast is measured on final colours. Endless ones (the floating
  // empty-state art, card sheen) and scroll-driven ones (the header shadow)
  // never finish on their own and don't change text colour, so skip them.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter(
          (a) =>
            a.timeline === document.timeline &&
            a.effect?.getComputedTiming().endTime !== Number.POSITIVE_INFINITY,
        )
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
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

import { expect, test } from "@playwright/test";
import { audit, signUp } from "./helpers";

test("visitors can read what's new and the roadmap, linked from the footer", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("navigation", { name: "About memcard" });
  // Visitors never get the "New" dot.
  await expect(footer.getByRole("link", { name: "What's new" })).toBeVisible();
  await expect(footer.getByTestId("whats-new-dot")).toHaveCount(0);

  await footer.getByRole("link", { name: "What's new" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What's new" })).toBeVisible();
  await expect(page).toHaveTitle(/What's new/);
  const entries = page.getByRole("main").getByRole("article");
  expect(await entries.count()).toBeGreaterThan(5);
  // Newest first.
  const dates = await page
    .locator("main article time")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("datetime") ?? ""));
  expect(dates).toEqual([...dates].sort().reverse());
  // Links into your own profile are only for signed-in players.
  await expect(page.getByRole("link", { name: /^Your badges/ })).toHaveCount(0);
  await audit(page);

  await page.getByRole("link", { name: /See what's coming next/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What's coming" })).toBeVisible();
  for (const stage of ["Coming next", "Later", "Not planned"]) {
    await expect(page.getByRole("heading", { level: 2, name: stage })).toBeVisible();
  }
  await expect(page.getByText("Epic Games Store and GOG libraries")).toBeVisible();
  await audit(page);
});

test("both pages are in the sitemap and canonical", async ({ page, request }) => {
  const sitemap = await (await request.get("/sitemap-0.xml")).text();
  expect(sitemap).toContain("/changelog</loc>");
  expect(sitemap).toContain("/roadmap</loc>");
  for (const path of ["/changelog", "/roadmap"]) {
    await page.goto(path);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      new RegExp(`${path}$`),
    );
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  }
});

test("signed-in players see a New dot until they open what's new", async ({ page }) => {
  const handle = await signUp(page, "news");
  const footer = page.getByRole("navigation", { name: "About memcard" });
  await expect(footer.getByTestId("whats-new-dot")).toBeVisible();
  await expect(
    footer.getByRole("link", { name: /What's new \(new since your last visit\)/ }),
  ).toBeVisible();

  await page.goto("/settings");
  const settingsLink = page.locator("#whats-new").getByRole("link", { name: /What's new/ });
  await expect(settingsLink.getByTestId("whats-new-dot")).toBeVisible();
  await settingsLink.click();
  await expect(page.getByRole("heading", { level: 1, name: "What's new" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Your badges/ })).toHaveAttribute(
    "href",
    `/u/${handle}/badges`,
  );
  // Seen: the dot goes away here and stays away on other pages.
  await expect(footer.getByTestId("whats-new-dot")).toHaveCount(0);
  await page.goto("/games");
  await expect(footer.getByRole("link", { name: "What's new" })).toBeVisible();
  await expect(footer.getByTestId("whats-new-dot")).toHaveCount(0);
});

test("privacy and guidelines are linked from the footer and sign-up, and in the sitemap", async ({
  page,
  request,
}) => {
  await page.goto("/sign-up");
  const form = page.getByRole("main");
  await expect(form.getByText(/16 or over/)).toBeVisible();
  await form.getByRole("link", { name: "privacy policy" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What other people see" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Contact" })).toBeVisible();
  await audit(page);

  await page
    .getByRole("navigation", { name: "About memcard" })
    .getByRole("link", { name: "Guidelines" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Community guidelines" })).toBeVisible();
  await audit(page);

  const sitemap = await (await request.get("/sitemap-0.xml")).text();
  expect(sitemap).toContain("/privacy</loc>");
  expect(sitemap).toContain("/guidelines</loc>");
});

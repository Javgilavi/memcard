import { expect, test } from "@playwright/test";

test("the site is installable: manifest, icons and an Apple icon", async ({ page, request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({ name: "memcard", start_url: "/", display: "standalone" });
  expect(manifest.icons.map((i: { purpose: string }) => i.purpose)).toEqual(
    expect.arrayContaining(["any", "maskable"]),
  );
  for (const icon of manifest.icons as { src: string }[]) {
    const response = await request.get(icon.src);
    expect(response.ok(), icon.src).toBe(true);
    expect(response.headers()["content-type"]).toBe("image/png");
  }

  await page.goto("/");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    "/manifest.webmanifest",
  );
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveCount(1);
});

test("without a connection, pages show the offline screen and recover", async ({
  page,
  context,
}) => {
  await page.goto("/");
  // Wait until the service worker is installed and controls the page.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) =>
        navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }),
      );
    }
  });

  await context.setOffline(true);
  await page.goto("/games");
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await expect(page).toHaveURL(/\/games$/);

  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();

  // Back online, the page that was asked for loads by itself.
  await context.setOffline(false);
  await expect(page.getByRole("heading", { name: "Browse" })).toBeVisible();
});

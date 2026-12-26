import { expect, type Page, test } from "@playwright/test";
import { playedDaily } from "./database";
import { readCode, signUp } from "./helpers";

/** What Chrome does when it can install the site, which it never can here: no real app is made. */
async function offerToInstall(page: Page) {
  await page.evaluate(() => {
    const prompt = async () => {
      document.documentElement.dataset.asked = "yes";
      window.dispatchEvent(new Event("appinstalled"));
    };
    window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt }));
  });
}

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

test("the app is one tap away where the browser can install it, and explained where it can't", async ({
  page,
}) => {
  await page.goto("/");
  // The page that catches the browser's offer isn't the one with the button.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await offerToInstall(page);
  const footer = page.getByRole("navigation", { name: "About memcard" });
  await footer.getByRole("link", { name: "Get the app" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Get the app" })).toBeVisible();
  await page.getByRole("button", { name: "Install memcard" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-asked", "yes");
  await expect(page.getByRole("status")).toHaveText(/^Installed\./);
  await expect(page.getByRole("button", { name: "Install memcard" })).toHaveCount(0);

  // Browsers that never offer it get the steps, and no button that does nothing.
  await page.reload();
  for (const device of ["iPhone and iPad", "Android", "Computer"])
    await expect(page.getByRole("region", { name: device }).getByRole("listitem")).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Install memcard" })).toHaveCount(0);
});

test("the app itself doesn't offer the app", async ({ page }) => {
  // The browser here can't open the site as an app: it only says that it did.
  await page.addInitScript(() => {
    const ask = window.matchMedia.bind(window);
    window.matchMedia = (query) => ask(query === "(display-mode: standalone)" ? "all" : query);
  });
  await page.goto("/install");
  await expect(page.getByRole("status")).toHaveText(/^You're using the app right now\./);
  await expect(page.getByRole("button", { name: "Install memcard" })).toHaveCount(0);
});

test("a phone's camera can open the page from a computer, in the dark theme too", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    colorScheme: "dark",
  });
  const page = await context.newPage();
  await page.goto("/install");
  const code = page.getByRole("img", { name: "A code that opens this page on a phone" });
  expect(new URL(await readCode(code)).pathname).toBe("/install");
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(code).toBeHidden();
  await context.close();
});

test("whoever comes back for the daily puzzle hears about the app once they've finished it", async ({
  page,
}) => {
  const handle = await signUp(page, "comesback");
  const offer = page.getByRole("main").getByRole("link", { name: "Get the app" });
  await playedDaily(handle, [0]);
  await page.goto("/daily");
  await expect(page.getByRole("button", { name: "Share result" })).toBeVisible();
  await expect(offer).toHaveCount(0);
  await playedDaily(handle, [1]);
  await page.reload();
  await offer.click();
  await expect(page).toHaveURL(/\/install$/);
});

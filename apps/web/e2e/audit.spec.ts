import { expect, test } from "@playwright/test";
import { safeNext } from "../src/lib/safe-next";
import { audit, gameCardLinks, logFinished, openGame, signUp } from "./helpers";

test("odd and broken addresses never end in a server error", async ({ request }) => {
  const addresses = [
    "/search?q=a&q=b",
    "/people?q=a&q=b",
    "/games?genre=a&genre=b",
    "/games?tag=a&tag=b",
    "/games?platform=%00",
    "/games?sort=title&genre=%00&tag=%00",
    "/games/hades?a=%00",
    "/games/%00",
    "/games/hades%2F..%2F",
    "/releases?year=a&year=b&month=%00",
    "/releases/%00",
    "/releases/2027-01%2F..",
    "/series/%00",
    "/series/dark-souls?sort=a&sort=b&page=%00",
    "/search?q=%00",
    "/community?q=%00",
    "/sign-in?next=/a&next=/b",
    "/sign-up?next=/a&next=/b",
    "/u/%00",
    "/u/%E0%A4%A",
    "/api/v1/games?genre=%00",
    "/api/v1/games/search?q=%00",
  ];
  for (const address of addresses) {
    const response = await request.get(address, { maxRedirects: 0 });
    expect(response.status(), address).toBeLessThan(500);
  }
});

test("a sign-in link can only lead back to this site", () => {
  expect(safeNext("/games/hades?a=1#b")).toBe("/games/hades?a=1#b");
  for (const bad of [
    undefined,
    "",
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/\t/evil.example",
    "/..//evil.example",
    "javascript:alert(1)",
  ]) {
    expect(safeNext(bad), String(bad)).toBe("/");
  }
});

test("every page carries the security headers", async ({ request }) => {
  for (const path of ["/", "/games/hades", "/sign-in", "/api/v1/games"]) {
    const headers = (await request.get(path)).headers();
    expect(headers["content-security-policy"], path).toContain("frame-ancestors 'none'");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["x-frame-options"], path).toBe("DENY");
    expect(headers["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
  }
  // The page whose address holds a secret keeps its stricter rule.
  const reset = await request.get("/reset-password?token=x");
  expect(reset.headers()["referrer-policy"]).toBe("no-referrer");
});

test("nothing a page loads is blocked by the content policy", async ({ page }) => {
  const blocked: string[] = [];
  page.on("console", (message) => {
    if (/content security policy/i.test(message.text())) blocked.push(message.text());
  });
  const handle = await signUp(page);
  for (const path of [
    "/",
    "/games/hades",
    "/daily",
    "/community/new",
    "/settings",
    "/settings/notifications",
    `/u/${handle}`,
  ])
    await page.goto(path, { waitUntil: "networkidle" });
  expect(blocked).toEqual([]);
});

test("sign out from Settings on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await signUp(page);
  await page.getByRole("link", { name: "You", exact: true }).click();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("link", { name: "Account", exact: true }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Sign in" }).first()).toBeVisible();
});

test("friends show on a game's page, in the activity page and in search", async ({ browser }) => {
  const palContext = await browser.newContext();
  const pal = await palContext.newPage();
  const palHandle = await signUp(pal, "aud");
  await openGame(pal, "celeste", "Celeste");
  await logFinished(pal, 4, "Tough and kind.");

  const meContext = await browser.newContext();
  const me = await meContext.newPage();
  await signUp(me);
  await openGame(me, "celeste", "Celeste");
  await expect(me.getByRole("heading", { name: "People you follow" })).toHaveCount(0);

  // Found from the main search, not only on the Find friends page.
  await me.goto(`/search?q=${palHandle}`);
  await me.getByRole("link", { name: `Player ${palHandle}` }).click();
  await me.getByRole("button", { name: "Follow" }).click();
  await expect(me.getByText(/You're following/)).toBeVisible();

  await me.goto("/games/celeste");
  const friends = me.locator("section", {
    has: me.getByRole("heading", { name: "People you follow" }),
  });
  await expect(friends.getByRole("img", { name: "4 out of 5 blocks" })).toBeVisible();
  await expect(friends.getByText("Finished")).toBeVisible();
  await audit(me);
  await friends.getByRole("link", { name: `Read review by Player ${palHandle}` }).click();
  await expect(me).toHaveURL(/\/saves\//);

  await me.goto("/");
  await me.getByRole("link", { name: "See all →" }).first().click();
  await expect(me.getByRole("heading", { level: 1, name: "Friends' activity" })).toBeVisible();
  await expect(me.getByText("Tough and kind.")).toBeVisible();
  await expect(me.getByText("That's everything so far.")).toBeVisible();
  await audit(me);
  await palContext.close();
  await meContext.close();
});

test("a library list counts its games and can be searched", async ({ page }) => {
  const handle = await signUp(page);
  for (const [query, title] of [
    ["hades", "Hades"],
    ["celeste", "Celeste"],
  ] as const) {
    await openGame(page, query, title);
    // The first game's toast may still be up when the second is queued: wait for its own answer.
    const saved = page.waitForResponse((response) => response.request().method() === "POST");
    await page.getByRole("button", { name: "Queued", exact: true }).click();
    await saved;
    await expect(page.getByText("Added to your queue").first()).toBeVisible();
  }
  await page.goto(`/u/${handle}/queue`);
  await expect(page.getByRole("link", { name: "Queued 2" })).toBeVisible();
  await expect(gameCardLinks(page)).toHaveCount(2);
  await page.goto(`/u/${handle}/queue?page=9`); // past the end: the last page there is
  await expect(gameCardLinks(page)).toHaveCount(2);
  await page.goto(`/u/${handle}/queue?q=CELEST`);
  await expect(gameCardLinks(page)).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Search this list" }).fill("zelda");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("No games here match “zelda”.")).toBeVisible();
  await audit(page);
  await page.getByRole("link", { name: "Clear search" }).click();
  await expect(gameCardLinks(page)).toHaveCount(2);
});

test("rate with the keyboard, and the edit and stats pages stay accessible", async ({ page }) => {
  const handle = await signUp(page);
  await openGame(page, "hades", "Hades");
  await logFinished(page, 3);
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  const rating = page.getByRole("slider", { name: "Rating" });
  await expect(rating).toHaveAttribute("aria-valuetext", "3 blocks");
  await rating.press("ArrowRight");
  await expect(rating).toHaveAttribute("aria-valuetext", "3½ blocks");
  await audit(page);
  await page.goto(`/u/${handle}/stats`);
  await expect(page.getByText("1 save", { exact: true })).toBeVisible();
  await audit(page);
});

test("the Find friends page fits a phone", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  await signUp(page);
  await openGame(page, "hades", "Hades");
  await page.getByRole("button", { name: "Playing", exact: true }).click();
  await page.waitForLoadState("networkidle");
  await page.goto("/people");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  await context.close();
});

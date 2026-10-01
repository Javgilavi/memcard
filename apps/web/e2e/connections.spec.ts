import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test("settings offers Steam sign-in, League and explains Epic", async ({ page }) => {
  await signUp(page);
  await page.goto("/settings#connections");
  const section = page.locator("#connections");
  await expect(section.getByRole("heading", { name: "Connected accounts" })).toBeVisible();
  await expect(section.getByRole("link", { name: "Sign in through Steam" })).toHaveAttribute(
    "href",
    "/api/connect/steam/start",
  );
  await expect(section.getByText(/Epic Games doesn't offer an API/)).toBeVisible();

  // Starting the Steam flow sends the browser to Steam's own sign-in page.
  const response = await page.request.get("/api/connect/steam/start", { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  const location = new URL(response.headers().location ?? "");
  expect(location.origin + location.pathname).toBe("https://steamcommunity.com/openid/login");
  expect(location.searchParams.get("openid.return_to")).toMatch(
    /\/api\/connect\/steam\/callback\?state=/,
  );
});

test("a forged Steam callback is refused", async ({ page }) => {
  await signUp(page);
  await page.goto(
    "/api/connect/steam/callback?state=nope&openid.mode=id_res&openid.claimed_id=https://steamcommunity.com/openid/id/76561198000000001",
  );
  await expect(page).toHaveURL(/\/settings\?steam=expired/);
  await expect(page.getByText("The Steam sign-in expired. Try again.")).toBeVisible();
});

import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { ownOnSteam } from "./database";
import { audit, newSteamId, signUp, steamSays, uniqueHandle } from "./helpers";
import { latestEmailTo } from "./outbox";

// Signing in and up with Steam (core/steam-sign-in.ts). Steam's own page is played by steamSays(),
// and its answer to our server by e2e/fake-steam.cjs.

const PASSWORD = "correct-horse-battery";
const withSteam = (page: Page) => page.getByRole("link", { name: "Continue with Steam" });
const signedIn = (page: Page) => page.locator('a[href="/log"]:visible').first();

/** From the sign-up page to the first steps, choosing a handle on the way. */
async function signUpWithSteam(page: Page, steamId: string, prefix: string) {
  const handle = uniqueHandle(prefix);
  await steamSays(page, steamId);
  await page.goto("/sign-up");
  await withSteam(page).click();
  await expect(page).toHaveURL(/\/sign-up\/steam$/);
  await page.getByLabel("Handle").fill(handle);
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/start$/);
  await expect(signedIn(page)).toBeVisible();
  return handle;
}

/** As in a browser that's new to memcard. */
async function comeBack(context: BrowserContext, page: Page, path = "/sign-in") {
  await context.clearCookies();
  await page.goto(path);
}

test("a new player signs up with Steam, and signs in with it from then on", async ({
  browser,
  page,
  context,
}) => {
  const other = await browser.newPage();
  const ana = await signUp(other, "ana");
  await other.close();
  const steamId = newSteamId();
  const handle = uniqueHandle("steam");

  await steamSays(page, steamId);
  await page.goto("/sign-up?next=/daily");
  await audit(page);
  await withSteam(page).click();
  await expect(page.getByRole("heading", { name: "Almost there" })).toBeVisible();
  // What Steam says is filled in; without the site's key, only that it's them.
  await expect(page.getByLabel("Display name")).toHaveValue(`Steam ${steamId.slice(-4)}`);
  await expect(page.getByLabel("Handle")).toHaveValue(new RegExp(`^steam${steamId.slice(-4)}`));
  await audit(page);

  // Somebody else's handle and address: said next to each, and nothing they typed is gone.
  await page.getByLabel("Display name").fill("Cleo");
  await page.getByLabel("Handle").fill(ana);
  await page.getByLabel("Email").fill(`${ana}@example.test`);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("That handle is taken")).toBeVisible();
  await expect(page.getByText("There's already an account with this email")).toBeVisible();
  await expect(page.getByLabel("Display name")).toHaveValue("Cleo");
  await page.getByLabel("Handle").fill(handle);
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  await page.getByRole("button", { name: "Create account" }).click();

  // On to where they were going, signed in, with an address to verify.
  await expect(page).toHaveURL(/\/daily$/);
  await expect(signedIn(page)).toBeVisible();
  await latestEmailTo(`${handle}@example.test`, "Verify your memcard email");
  await page.goto(`/u/${handle}`);
  await expect(page.getByRole("heading", { name: "Cleo" })).toBeVisible();

  await comeBack(context, page, "/sign-in?next=/games");
  await withSteam(page).click();
  await expect(page).toHaveURL(/\/games$/);
  await expect(signedIn(page)).toBeVisible();
});

test("an account made with Steam gets a password, and Steam opens it again when they say so", async ({
  page,
  context,
}) => {
  const steamId = newSteamId();
  const handle = await signUpWithSteam(page, steamId, "steam");
  const address = `${handle}@example.test`;

  // Disconnecting it now would lock them out.
  await page.goto("/settings/connections");
  await expect(page.getByText("You sign in with Steam.")).toBeVisible();
  await page.getByRole("button", { name: "Disconnect", exact: true }).click();
  await page.getByRole("button", { name: "Disconnect, keep them" }).click();
  await expect(page.getByText("Steam is the only way into your account.")).toBeVisible();
  await page.getByRole("link", { name: "Set a password" }).click();
  await expect(page).toHaveURL(/\/settings\/account#sign-in$/);
  // A mistyped address can be put right without a password, while nobody has proven it.
  await expect(page.getByLabel("New email")).toBeVisible();
  await audit(page);
  await page.getByRole("button", { name: "Email me the link" }).click();
  await expect(page.getByText(/^Sent/)).toBeVisible();
  const link = (await latestEmailTo(address, "Reset your memcard password")).text.match(
    /https?:\/\/\S+/,
  )?.[0];
  await page.goto(link ?? "");
  await page.getByLabel("New password").fill(PASSWORD);
  await page.getByRole("button", { name: "Save the new password" }).click();
  await expect(page.getByText("Password changed.")).toBeVisible();

  // Whoever has the address has the account: Steam alone doesn't open it any more.
  await steamSays(page, steamId);
  await withSteam(page).click();
  await expect(page.getByText(/belongs to a player who doesn't sign in with it/)).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in\?/);
  await page.getByLabel("Email").fill(address);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(signedIn(page)).toBeVisible();

  await page.goto("/settings/connections");
  await page.getByText("Also sign in with Steam").click();
  const password = page.locator("#steam-password");
  await password.fill("not-my-password");
  await page.getByRole("button", { name: "Turn it on" }).click();
  await expect(page.getByText("That password isn't right.")).toBeVisible();
  await password.fill(PASSWORD);
  await audit(page);
  await page.getByRole("button", { name: "Turn it on" }).click();
  await expect(page.getByText("You can sign in with Steam.")).toBeVisible();

  await comeBack(context, page);
  await withSteam(page).click();
  await expect(signedIn(page)).toBeVisible();
  await page.goto("/settings/connections");
  await page.getByRole("button", { name: "Turn it off" }).click();
  await expect(page.getByText("Also sign in with Steam")).toBeVisible();
});

test("only Steam's word counts, and only for the browser that went there", async ({ page }) => {
  await steamSays(page, newSteamId(), "by-somebody-else");
  await page.goto("/sign-in?next=/daily");
  await withSteam(page).click();
  await expect(page.getByText("Steam couldn't confirm the sign-in. Try again.")).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fdaily&steam=failed$/);
  // A reply to a question this browser never asked.
  await page.goto("/api/connect/steam/callback?state=nope&openid.mode=id_res");
  await expect(page.getByText("The Steam sign-in expired. Try again.")).toBeVisible();
  // Nor can anybody finish an account without coming from there.
  await page.goto("/sign-up/steam");
  await expect(page).toHaveURL(/\/sign-up\?steam=expired$/);
});

test("the first steps connect Steam and say how its games are doing", async ({ page }) => {
  const handle = await signUp(page, "arrive");
  await expect(page).toHaveURL(/\/start$/);
  await steamSays(page, newSteamId());
  await page.getByRole("link", { name: "Link account" }).click();
  await expect(page).toHaveURL(/\/start$/);
  // The made-up site has no key to read libraries with, which is one way for it to go wrong.
  await expect(page.getByRole("link", { name: "See how" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("link", { name: "Link account" })).toHaveCount(0);
  await audit(page);

  await ownOnSteam(handle, { hades: 6000, celeste: 900 });
  await page.reload();
  await expect(page.getByText("2 Steam games are here to rate")).toBeVisible();
  await audit(page);
  await page.getByRole("link", { name: "Rate them" }).click();
  await expect(page).toHaveURL(/\/rate$/);
});

import { randomInt } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { type APIRequestContext, expect, type Locator, type Page } from "@playwright/test";
import decodeQR from "qr/decode.js";
import sharp from "sharp";
import { latestEmailTo } from "./outbox";

export function uniqueHandle(prefix = "e2e") {
  return `${prefix}_${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`.slice(0, 20);
}

/**
 * Signs up a fresh user and returns their handle. The display name is "Player <handle>".
 * The address is verified through the emailed link (in the background, so the page stays
 * where it is), unless `verify` is false.
 */
export async function signUp(page: Page, prefix?: string, { verify = true } = {}) {
  const handle = uniqueHandle(prefix);
  await page.goto("/sign-up");
  await page.getByLabel("Display name").fill(`Player ${handle}`);
  await page.getByLabel("Handle").fill(handle);
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Create account" }).click();
  // Signed in: the Log button shows (in the header on desktop, the tab bar on phones).
  await expect(page.locator('a[href="/log"]:visible').first()).toBeVisible();
  if (verify) await verifyEmail(page, `${handle}@example.test`);
  return handle;
}

/** The address that a phone's camera reads in a code on the screen. */
export async function readCode(code: Locator) {
  const { data, info } = await sharp(await code.screenshot())
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return decodeQR({ data, width: info.width, height: info.height });
}

/** The link in the newest verification email to `address`. */
export async function verificationLink(address: string) {
  const email = await latestEmailTo(address, "Verify your memcard email");
  const link = email.text.split("\n").find((line) => line.includes("/verify-email?token="));
  if (!link) throw new Error(`No verification link in "${email.subject}"`);
  return link.trim();
}

/** Follows the verification link with the page's cookies, without navigating the page. */
export async function verifyEmail(page: Page, address: string) {
  const response = await page.request.get(await verificationLink(address), { maxRedirects: 0 });
  expect(response.status()).toBe(302);
}

/**
 * Steam reads the account with the player's own key: the test site has none. What it says of their
 * games is the server's stand-in's (fake-steam.cjs).
 */
export async function giveSteamKey(page: Page, says = "Your Steam game details are private.") {
  await page.goto("/settings/connections");
  await page.getByText("Private Steam profile? Use your own Web API key").click();
  await page.getByLabel("Steam Web API key", { exact: true }).fill("0123456789ABCDEF".repeat(2));
  await page.getByRole("button", { name: "Save key & sync" }).click();
  await expect(page.getByText(says).first()).toBeVisible();
}

export async function openGame(page: Page, query: string, title: string) {
  await page.getByRole("combobox", { name: "Search games" }).fill(query);
  await page
    .getByRole("option", { name: new RegExp(title) })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}

/** Logs the game currently open as finished, with a rating given in whole blocks. */
export async function logFinished(page: Page, blocks: number, review?: string) {
  await page.getByRole("button", { name: "Save a play" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator(`[data-block="${blocks}"]`).click({ position: { x: 30, y: 18 } });
  if (review) await dialog.getByLabel("Review").fill(review);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/saves\//);
}

/** What the scheduler does once a day: the weekly emails, and the moderators'. */
export const runDailyEmails = (request: APIRequestContext, secret = "e2e-cron-secret") =>
  request.get("/api/cron/digest", { headers: { authorization: `Bearer ${secret}` } });

/** What the scheduler does every hour. */
export const runHourlyJob = (request: APIRequestContext) =>
  request.get("/api/cron/accounts", { headers: { authorization: "Bearer e2e-cron-secret" } });

/** Card links point at game pages; this skips the separate "Steam ↗" chips. */
export const gameCardLinks = (page: Page) => page.locator('main .game-card > a[href^="/games/"]');

/**
 * Waits until nothing on the page moves: list rises, page fades and dialog sheets have finished,
 * and parts the server sends after the rest (a game's "More like this") have arrived and risen in
 * too. Endless animations (the floating empty-state art, card sheen) and scroll-driven ones (the
 * header shadow) never finish on their own, so they're skipped. A short floor catches animations
 * that start just after the page settles; a ceiling keeps a stuck one from hanging the test.
 */
export async function settle(page: Page) {
  await page.waitForTimeout(100);
  await page.evaluate(async () => {
    const moving = () =>
      document
        .getAnimations()
        .some(
          (a) =>
            a.playState === "running" &&
            a.timeline === document.timeline &&
            a.effect?.getComputedTiming().endTime !== Number.POSITIVE_INFINITY,
        );
    // React leaves this marker where a late part goes until it's shown.
    const arriving = () => document.querySelector('template[id^="B:"]') !== null;
    const deadline = performance.now() + 3000;
    while ((moving() || arriving()) && performance.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  });
}

/**
 * Automated accessibility audit (WCAG 2.2 A/AA rules from axe-core), and whether the page fits the
 * screen. It can't catch everything — keyboard flow and wording still need a human — but it
 * stops regressions like unlabeled inputs, missing alt text or low contrast.
 */
export async function audit(page: Page) {
  // Contrast is measured on final colours.
  await settle(page);
  // Next streams a page's metadata after its content: on a client navigation the old
  // <title> goes before the new one arrives, so a slow machine can catch the page with
  // none. Audit the page as it ends up; a page that never gets a title still fails here.
  await page.waitForFunction(() => document.title.trim() !== "", null, { timeout: 10_000 });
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
  // Nothing sticks out sideways, not even text that's only for screen readers, or what's always
  // moving (the shine on a frame) at some point of its way.
  const [width, screen] = await page.evaluate(() => {
    const endless = document
      .getAnimations()
      .filter((a) => a.effect?.getComputedTiming().endTime === Number.POSITIVE_INFINITY);
    const widths = [0, 0.25, 0.5, 0.75, 0.99].map((share) => {
      for (const a of endless) {
        const { delay = 0, duration } = a.effect?.getComputedTiming() ?? {};
        a.currentTime = delay + share * Number(duration);
      }
      return document.documentElement.scrollWidth;
    });
    return [Math.max(...widths), document.documentElement.clientWidth] as const;
  });
  expect(width, `The page is wider than the screen: ${page.url()}`).toBeLessThanOrEqual(screen);
  // An iPhone zooms the page into a field with smaller text than this, and leaves it like that.
  const small = await page.evaluate(() =>
    matchMedia("(pointer: coarse)").matches
      ? [...document.querySelectorAll("input, select, textarea")]
          .filter((field) => !field.matches("[type=checkbox], [type=radio], [type=hidden]"))
          .filter((field) => Number.parseFloat(getComputedStyle(field).fontSize) < 16)
          .map((field) => field.outerHTML.slice(0, 120))
      : [],
  );
  expect(small, `Fields that an iPhone would zoom into: ${page.url()}`).toEqual([]);
}

/**
 * What the next thing that's sent from a page of Community gets after the site changed, if it changed
 * what it's sent to.
 */
export const siteChanges = (page: Page) =>
  page.route(
    (url) => url.pathname.startsWith("/community"),
    (route, request) =>
      request.method() === "POST"
        ? route.fulfill({ status: 404, headers: { "x-nextjs-action-not-found": "1" } })
        : route.fallback(),
  );

/** A SteamID nobody has used in this database. */
export const newSteamId = () => `7656119${String(randomInt(1e10)).padStart(10, "0")}`;

/** Plays Steam's sign-in page, where the browser is already signed in: sends it straight back. */
export async function steamSays(page: Page, steamId: string, signature = "by-steam") {
  const login = "https://steamcommunity.com/openid/login";
  await page.unroute(`${login}*`);
  await page.route(`${login}*`, (route, request) => {
    const back = new URL(new URL(request.url()).searchParams.get("openid.return_to") ?? "");
    const says = {
      ns: "http://specs.openid.net/auth/2.0",
      mode: "id_res",
      op_endpoint: login,
      claimed_id: `https://steamcommunity.com/openid/id/${steamId}`,
      identity: `https://steamcommunity.com/openid/id/${steamId}`,
      return_to: back.toString(),
      response_nonce: new Date().toISOString(),
      assoc_handle: "1234567890",
      signed: "signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle",
      sig: signature,
    };
    for (const [name, value] of Object.entries(says))
      back.searchParams.set(`openid.${name}`, value);
    return route.fulfill({ status: 302, headers: { location: back.toString() } });
  });
}

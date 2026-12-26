import { randomUUID } from "node:crypto";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { playedDaily } from "./database";
import { audit, runHourlyJob, signUp } from "./helpers";
import { pushesTo } from "./outbox";

// Playwright's usual browser is a light one that refuses every notification: this is the full one.
test.use({ channel: "chromium" });

/**
 * Browsers can't reach their push service here, so it's replaced on both sides: the page gets an
 * address made up for it, the site keeps what it would send there in its outbox, and the test
 * hands that to the page's service worker, as the browser would.
 */
async function withPushService(page: Page) {
  const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
  await page.context().grantPermissions(["notifications"]);
  await page.addInitScript((address) => {
    const subscription = {
      toJSON: () => ({
        endpoint: address,
        keys: {
          p256dh:
            "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
          auth: "BTBZMqHH6r4Tts7J_aSIgg",
        },
      }),
      unsubscribe: async () => true,
    } as unknown as PushSubscription;
    PushManager.prototype.subscribe = async () => subscription;
    PushManager.prototype.getSubscription = async () => subscription;
  }, endpoint);
  return endpoint;
}

/** What the browser does when a message comes in: the service worker shows it. */
async function deliver(page: Page, message: object) {
  const cdp = await page.context().newCDPSession(page);
  const registered = new Promise<string>((resolve) => {
    cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
      const [registration] = registrations.filter(({ isDeleted }) => !isDeleted);
      if (registration) resolve(registration.registrationId);
    });
  });
  await cdp.send("ServiceWorker.enable");
  await cdp.send("ServiceWorker.deliverPushMessage", {
    origin: new URL(page.url()).origin,
    registrationId: await registered,
    data: JSON.stringify(message),
  });
  await cdp.detach();
}

const shown = (page: Page) =>
  page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return (await registration.getNotifications()).map(({ title, body }) => ({ title, body }));
  });

const section = (page: Page) => page.locator("#notifications");

async function turnOn(page: Page) {
  await page.goto("/settings/notifications");
  await expect(section(page).getByText("Off in this browser.")).toBeVisible();
  await section(page).getByRole("button", { name: "Turn on notifications" }).click();
  await expect(section(page).getByText("On in this browser.")).toBeVisible();
}

/** Signs in and stays in Settings. */
async function signIn(page: Page, handle: string) {
  await page.goto("/sign-in?next=/settings/notifications");
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(section(page)).toBeVisible();
}

/** Another player, who follows someone. */
async function followedBy(browser: Browser, handle: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const fan = await signUp(page, "fan");
  await page.goto(`/u/${handle}`);
  await page.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(page.getByText(/You're following/)).toBeVisible();
  await context.close();
  return fan;
}

test("a player hears about a new follower with memcard closed", async ({ page, browser }) => {
  test.slow(); // Several players, each signing up.
  const endpoint = await withPushService(page);
  const handle = await signUp(page, "notified");
  await page.goto("/notifications");
  await page.getByRole("link", { name: "Turn on notifications" }).click();
  await expect(page).toHaveURL(/\/settings\/notifications$/);
  await section(page).getByRole("button", { name: "Turn on notifications" }).click();
  await expect(section(page).getByText("On in this browser.")).toBeVisible();
  // The first one comes at once, to show they arrive.
  expect(await pushesTo(endpoint)).toMatchObject([{ title: "Notifications are on", unread: 0 }]);
  await audit(page);
  await page.goto("/notifications");
  await expect(page.getByRole("link", { name: "Turn on notifications" })).toHaveCount(0);

  const fan = await followedBy(browser, handle);
  await expect.poll(async () => (await pushesTo(endpoint)).length).toBe(2);
  const [, news] = await pushesTo(endpoint);
  expect(news).toMatchObject({
    title: "New follower",
    body: `Player ${fan} started following you`,
    unread: 1,
  });

  // It shows, and the page that's open counts it on the bell.
  await page.goto("/games");
  // Again if it came before the page was ready to hear it: it would have counted it by itself.
  await expect(async () => {
    await deliver(page, { ...news, unread: 7 });
    await expect(page.getByRole("link", { name: "Notifications, 7 unread" })).toBeVisible({
      timeout: 1000,
    });
  }).toPass();
  expect(await shown(page)).toEqual([{ title: news?.title, body: news?.body }]);

  // Touching it leads to the new follower, and leaves it read.
  await page.goto(String(news?.url));
  await expect(page).toHaveURL(new RegExp(`/u/${fan}$`));
  await expect(page.getByRole("link", { name: "Notifications", exact: true })).toBeVisible();
  // The phone's own list empties once they read the inbox.
  await page.goto("/notifications");
  await expect(page.getByRole("link", { name: /started following you/ })).toBeVisible();
  const another = await followedBy(browser, handle);
  await page.reload();
  await expect(page.getByRole("link", { name: new RegExp(another) })).toBeVisible();
  await expect.poll(() => shown(page)).toEqual([]);
});

test("they stop from Settings, and where someone signs out or another player signs in", async ({
  page,
  browser,
}) => {
  test.slow(); // Several players, each signing up.
  const endpoint = await withPushService(page);
  const handle = await signUp(page, "devices");
  await turnOn(page);

  // The same player, in another browser.
  const context = await browser.newContext();
  const other = await context.newPage();
  const elsewhere = await withPushService(other);
  await signIn(other, handle);
  await turnOn(other);
  await expect(section(other).getByRole("listitem")).toHaveCount(1);
  await followedBy(browser, handle);
  for (const address of [endpoint, elsewhere])
    await expect.poll(async () => (await pushesTo(address)).length).toBe(2);

  // Off in the first one, from the second.
  await section(other)
    .getByRole("button", { name: /^Turn off notifications on Chrome/ })
    .click();
  await expect(section(other).getByRole("listitem")).toHaveCount(0);
  await page.reload();
  await expect(section(page).getByText("Off in this browser.")).toBeVisible();

  // On again there, but its session ends and someone else opens an account.
  await turnOn(page);
  await page.context().clearCookies({ name: /session/ });
  await signUp(page, "newcomer");
  await followedBy(browser, handle);
  await expect.poll(async () => (await pushesTo(elsewhere)).length).toBe(3);
  expect(await pushesTo(endpoint)).toHaveLength(3); // The third is the one for turning them on.

  // Signing out turns them off too.
  await other.goto("/settings/account");
  await other.getByRole("button", { name: "Sign out" }).filter({ visible: true }).first().click();
  await expect(other).toHaveURL(/\/$/);
  await signIn(other, handle);
  await expect(section(other).getByText("Off in this browser.")).toBeVisible();
  await expect(section(other).getByRole("listitem")).toHaveCount(0);
  await context.close();
});

test("a browser that can't have them says why", async ({ page }) => {
  await signUp(page, "without");
  await page.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { get: () => "denied" });
  });
  await page.goto("/settings/notifications");
  await expect(section(page).getByText(/is blocking memcard's notifications/)).toBeVisible();
  await expect(section(page).getByRole("button")).toHaveCount(0);
  // An iPhone's browser, before memcard is on the Home Screen.
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, "PushManager");
    Object.defineProperty(navigator, "standalone", { value: false });
  });
  await page.reload();
  await expect(section(page).getByText(/first add memcard to your Home Screen/)).toBeVisible();
  await audit(page);
});

/** A time zone where it's between 8 and 9 in the evening right now. */
function whereItsEvening() {
  const ahead = (20 - new Date().getUTCHours() + 24) % 24;
  // Named the other way round: Etc/GMT-3 is three hours ahead.
  return ahead > 12 ? `Etc/GMT+${24 - ahead}` : `Etc/GMT-${ahead}`;
}

test("the daily puzzle's reminder comes in the evening, until it's played", async ({ browser }) => {
  test.slow(); // The hourly job does a lot more than this.
  const context = await browser.newContext({ timezoneId: whereItsEvening() });
  const page = await context.newPage();
  const endpoint = await withPushService(page);
  const handle = await signUp(page, "reminded");
  await playedDaily(handle, [1, 2]);

  // It needs notifications: they're a tap away on the same page.
  const daily = page.locator("#daily");
  await page.goto("/settings/notifications");
  await expect(daily.getByText("turn those on first, above")).toBeVisible();
  await expect(daily.getByRole("button")).toHaveCount(0);
  await turnOn(page);
  await daily.getByRole("button", { name: "Remind me" }).click();
  await expect(daily.getByRole("status")).toHaveText("On.");
  await audit(page);

  await runHourlyJob(page.request);
  await runHourlyJob(page.request);
  const reminders = async () => (await pushesTo(endpoint)).filter(({ tag }) => tag === "daily");
  await expect.poll(async () => (await reminders()).length).toBe(1);
  expect((await reminders())[0]).toMatchObject({ title: "2 days in a row", url: "/daily" });

  await daily.getByRole("button", { name: "Stop reminding me" }).click();
  await expect(daily.getByRole("status")).toHaveText("Off.");
  // Whoever has played finds the way to it under the puzzle.
  await playedDaily(handle, [0]);
  await page.goto("/daily");
  await page.getByRole("link", { name: "Remind me in the evening" }).click();
  await expect(daily.getByRole("button", { name: "Remind me" })).toBeVisible();
  await context.close();
});

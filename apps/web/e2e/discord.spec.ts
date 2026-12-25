import { expect, type Page, test } from "@playwright/test";
import { audit, logFinished, openGame, signUp } from "./helpers";
import { discordPosts } from "./outbox";

/** A webhook of the made-up Discord: how it ends says what becomes of it (e2e/fake-services.cjs). */
const webhook = (last: number) => `${Date.now()}${Math.floor(Math.random() * 9000 + 1000)}${last}`;
const addressOf = (id: string) => `https://discord.com/api/webhooks/${id}/${"e2e-".repeat(17)}`;

async function connect(page: Page, address: string) {
  await page.goto("/settings/connections");
  await page.getByLabel("Webhook address").fill(address);
  await page.locator("#discord").getByRole("button", { name: "Connect" }).click();
}

test("what a player finishes and reviews is posted in their Discord channel", async ({ page }) => {
  const handle = await signUp(page, "disc");
  const id = webhook(7);
  await connect(page, "https://example.com/api/webhooks/1/2");
  await expect(page.getByText("That's not a webhook's address.")).toBeVisible();
  await connect(page, addressOf(webhook(0)));
  await expect(page.getByText("Discord doesn't know that webhook.")).toBeVisible();
  await connect(page, addressOf(id));
  await expect(page.getByText(/^Posting through the webhook “Captain Hook” since/)).toBeVisible();
  // The address isn't shown again, and neither is it anywhere in the page.
  await expect(page.getByLabel("Webhook address")).toBeHidden();
  expect(await page.content()).not.toContain(id);
  expect(await discordPosts(id)).toHaveLength(1);

  await openGame(page, "hades", "Hades");
  await logFinished(page, 4, "Every run *tells* a story. @everyone");
  await expect.poll(async () => (await discordPosts(id)).length).toBe(2);
  const [, post] = await discordPosts(id);
  expect(post?.allowed_mentions).toEqual({ parse: [] });
  expect(post?.embeds[0]).toMatchObject({
    title: expect.stringMatching(/ finished Hades$/),
    url: expect.stringMatching(/\/saves\/[\da-f-]{36}$/),
    description: "4/5\n“Every run \\*tells\\* a story. @everyone”",
    thumbnail: { url: expect.stringMatching(/^https?:\/\/.+/) },
  });

  // A change to what was said isn't news, and neither is an old game that joins the diary.
  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Review").fill("Every run tells a story, and I want them all.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("and I want them all.")).toBeVisible();
  expect(await discordPosts(id)).toHaveLength(2);

  await page.goto("/settings/connections");
  await page.getByRole("button", { name: "Stop posting" }).click();
  await expect(page.getByLabel("Webhook address")).toBeVisible();
  await openGame(page, "celeste", "Celeste");
  await logFinished(page, 5);
  await expect(page).toHaveURL(/\/saves\//);
  await page.goto(`/u/${handle}/diary`);
  expect(await discordPosts(id)).toHaveLength(2);
});

test("a webhook deleted in Discord is noticed, and another takes its place", async ({
  browser,
}) => {
  const page = await (await browser.newContext()).newPage();
  await signUp(page, "disc");
  await connect(page, addressOf(webhook(1)));
  await expect(page.getByText(/^Posting through the webhook/)).toBeVisible();
  await audit(page);
  await openGame(page, "hades", "Hades");
  await logFinished(page, 4);
  await expect(async () => {
    await page.goto("/settings/connections");
    await expect(page.getByText(/isn't in Discord any more/)).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByText("Where do I get it?").click();
  await audit(page);
  const id = webhook(7);
  await page.getByLabel("Webhook address").fill(addressOf(id));
  await page.locator("#discord").getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText(/^Posting through the webhook/)).toBeVisible();
  expect(await discordPosts(id)).toHaveLength(1);
});

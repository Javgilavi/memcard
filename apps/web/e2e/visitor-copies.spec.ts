import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { logFinished, openGame, signUp } from "./helpers";

// Visitors' copies of pages last for hours (VISITOR_PAGES in next.config.ts), so everything a
// player does that others can see has to clear the ones that show it (lib/visitor-copies.ts).

/** The copies cleared so far that include this game's page, oldest first (cleared-copies.cjs). */
function clearings(slug: string) {
  const log = join(test.info().project.testDir, "..", ".e2e-cleared-copies.log");
  const lines = readFileSync(log, { encoding: "utf8", flag: "a+" }).split("\n");
  return lines.map((line) => line.split(" ")).filter((tags) => tags.includes(`game-${slug}`));
}

test("what players do clears visitors' copies of the pages that show it", async ({
  page,
  browser,
}, { project }) => {
  // Games no other test touches, one for each project: they run side by side.
  const [slug, title] =
    project.name === "mobile" ? ["tunic", "Tunic"] : ["outer-wilds", "Outer Wilds"];
  const game = `/games/${slug}`;
  /** Does it, waits for the copies it clears, and returns their tags. */
  async function clearedBy(what: string, act: () => Promise<unknown>) {
    const before = clearings(slug).length;
    await act();
    await expect.poll(() => clearings(slug).length, { message: what }).toBe(before + 1);
    const tags = clearings(slug).at(-1) ?? [];
    // Its page, with its light versions, and the pages that gather what players do.
    expect(tags, what).toEqual(
      expect.arrayContaining([
        `game-${slug}`,
        `game-${slug}.md`,
        `game-${slug}.json`,
        "front-page",
        "shelves",
        "community",
      ]),
    );
    return tags;
  }

  const author = await signUp(page, "copies");
  await openGame(page, title, title);
  await clearedBy("logging it", () => logFinished(page, 4, `Seen by ${author}.`));
  const save = page.url();

  const fan: Page = await (await browser.newContext()).newPage();
  await signUp(fan, "copyfan");
  await fan.goto(game);
  await clearedBy("liking a review", () =>
    fan.getByRole("button", { name: `Like Player ${author}'s review` }).click(),
  );
  await fan.goto(save);
  await fan.getByLabel("Your comment", { exact: true }).fill("Agreed.");
  await clearedBy("commenting on a review", () =>
    fan.getByRole("button", { name: "Comment", exact: true }).click(),
  );
  await fan.goto(`/community/new?game=${slug}`);
  await fan.getByLabel("Title", { exact: true }).fill("What would you ask its makers?");
  await fan.getByLabel("Your post").fill("I'd start with how they came up with the ending.");
  await clearedBy("starting a discussion", () =>
    fan.getByRole("button", { name: /Publish discussion/ }).click(),
  );
  await expect(fan).toHaveURL(/\/community\/[0-9a-f-]{36}$/);

  await page.goto(fan.url());
  await page.getByLabel("Join the conversation").fill("Where the music comes from.");
  await clearedBy("replying", () => page.getByRole("button", { name: "Post reply" }).click());
  await page.goto(game);
  await page.locator("summary", { hasText: "Add to a shelf" }).click();
  await page.getByRole("link", { name: `New shelf with ${title}` }).click();
  await page.getByLabel("Name").fill(`Kept by ${author}`);
  await clearedBy("putting it on a shelf", () =>
    page.getByRole("button", { name: "Create shelf" }).click(),
  );

  // Share pictures quote reviews: changing or deleting one clears those too.
  await page.goto(`${save}/edit`);
  await page.getByLabel("Review").fill(`Seen again by ${author}.`);
  expect(
    await clearedBy("changing a review", () =>
      page.getByRole("button", { name: "Save", exact: true }).click(),
    ),
  ).toContain("player-cards");
  await expect(page).toHaveURL(save);
  page.once("dialog", (dialog) => dialog.accept());
  expect(
    await clearedBy("deleting it", () =>
      page.getByRole("button", { name: "Delete this save" }).click(),
    ),
  ).toContain("player-cards");
  await fan.context().close();
});

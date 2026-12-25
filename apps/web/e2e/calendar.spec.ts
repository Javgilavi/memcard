import { expect, test } from "@playwright/test";
import { announceGame } from "./database";
import { audit, logFinished, signUp } from "./helpers";

/** A day some weeks away that doesn't stand for "some day that year". */
function comingDay() {
  const day = new Date(Date.now() + 40 * 86_400_000);
  if (/-(12-31|01-01)$/.test(day.toISOString().slice(0, 10))) day.setUTCDate(day.getUTCDate() + 3);
  return day;
}

test("the calendar says what's coming out, and a tap puts it on the wishlist", async ({ page }) => {
  const title = `Slow Bloom ${Date.now().toString(36)}`;
  const day = comingDay();
  const game = await announceGame(title, day.toISOString().slice(0, 10));
  const inWords = (options: Intl.DateTimeFormatOptions) =>
    day.toLocaleDateString("en-GB", { timeZone: "UTC", ...options });
  try {
    const main = page.getByRole("main");
    // Browse leads there. A visitor's wish takes them to sign in, and back.
    await page.goto("/games");
    await main.getByRole("link", { name: "Releases" }).click();
    await expect(page).toHaveURL(/\/releases$/);
    await expect(main.getByRole("heading", { level: 1 })).toHaveText("Release calendar");
    const its = inWords({ weekday: "long", day: "numeric", month: "long" });
    const onItsDay = main.getByRole("listitem").filter({ has: page.getByText(its) });
    await expect(onItsDay.getByTitle(title)).toBeVisible();
    await audit(page);
    await onItsDay.getByRole("link", { name: `Wishlist ${title}` }).click();
    await expect(page).toHaveURL(/\/sign-in\?next=%2Freleases$/);

    await signUp(page, "calendar");
    await page.goto("/releases");
    const wish = onItsDay.getByRole("button", { name: `Wishlist ${title}` });
    await expect(wish).toHaveAttribute("aria-pressed", "false");
    await wish.click();
    await expect(wish).toHaveAttribute("aria-pressed", "true");
    await audit(page);

    // It's on their wishlist everywhere: in its month, in Browse and on its own page.
    const month = inWords({ month: "long", year: "numeric" });
    await main
      .getByRole("navigation", { name: "Months" })
      .getByRole("link", { name: new RegExp(`^${inWords({ month: "short" })}\\b`) })
      .click();
    await expect(main.getByRole("heading", { level: 1 })).toHaveText(`Games out in ${month}`);
    await expect(wish).toHaveAttribute("aria-pressed", "true");
    await audit(page);
    await page.goto("/games?sort=upcoming&genre=puzzle&platform=win");
    const inBrowse = main.getByRole("button", { name: `Wishlist ${title}` });
    await expect(inBrowse).toHaveAttribute("aria-pressed", "true");
    await page.goto(`/games/${game.slug}`);
    await expect(main).toContainText("It isn't out yet. We'll tell you when it is.");
    await main.getByRole("link", { name: inWords({ day: "numeric", month: "long" }) }).click();
    await expect(main.getByRole("heading", { level: 1 })).toHaveText(`Games out in ${month}`);
    await page.goBack();

    // With another status it says which, and nobody loses it with a tap.
    await main.getByRole("button", { name: "Queued", exact: true }).click();
    await expect(page.getByText("Added to your queue")).toBeVisible();
    await page.goto(`/releases/${day.toISOString().slice(0, 7)}`);
    await expect(main.getByRole("listitem").filter({ hasText: title }).last()).toContainText(
      "Queued",
    );
    await expect(wish).toHaveCount(0);

    // Off again.
    await page.goto(`/games/${game.slug}`);
    await main.getByRole("button", { name: "Wishlist", exact: true }).click();
    await expect(page.getByText("Added to your wishlist")).toBeVisible();
    await page.goto("/releases");
    await wish.click();
    await expect(wish).toHaveAttribute("aria-pressed", "false");
    await page.reload();
    await expect(wish).toHaveAttribute("aria-pressed", "false");
  } finally {
    await game.gone();
  }
});

test("any month of the past shows its games, and which ones you've played", async ({ page }) => {
  const main = page.getByRole("main");
  await signUp(page, "timemachine");
  await page.goto("/games/hollow-knight");
  await logFinished(page, 4);

  await page.goto("/releases");
  await main.getByLabel("Month", { exact: true }).selectOption("February");
  await main.getByLabel("Year", { exact: true }).selectOption("2017");
  await main.getByRole("button", { name: "Show me" }).click();
  await expect(page).toHaveURL(/\/releases\/2017-02$/);
  await expect(main.getByRole("heading", { level: 1 })).toHaveText("Games out in February 2017");
  const knight = main.getByRole("listitem").filter({ hasText: "Hollow Knight" });
  await expect(knight).toContainText("24 Feb 2017");
  await expect(knight).toContainText("Played, 4 blocks");
  await expect(main.getByRole("listitem").filter({ hasText: "Horizon Zero Dawn" })).toContainText(
    "28 Feb 2017",
  );
  await audit(page);
  // The other months of that year are a tap away, and one with nothing in it says so.
  const months = main.getByRole("navigation", { name: "Months" });
  await months.getByRole("link", { name: "Jan 2017" }).click();
  await expect(page).toHaveURL(/\/releases\/2017-01$/);
  await page.goto("/releases/1971-02");
  await expect(main).toContainText("Nothing we know of");
  await audit(page);

  // Without scripts the form asks for the month this way.
  await page.goto("/releases?month=02&year=2017");
  await expect(page).toHaveURL(/\/releases\/2017-02$/);
  for (const other of ["1970-12", "2017-13", "february", "2099-01"])
    expect((await page.request.get(`/releases/${other}`)).status(), other).toBe(404);
  for (const path of ["/releases", "/releases/2017-02"]) {
    const picture = await page.request.get(`${path}/opengraph-image`);
    expect(picture.status(), path).toBe(200);
    expect(picture.headers()["content-type"], path).toBe("image/png");
  }
});

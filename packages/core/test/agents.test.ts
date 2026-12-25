import { gameSeries, series } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { agentGameMarkdown, describeGameForAgents, logSave } from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

describe("games for AI assistants", () => {
  it("returns null for a game that doesn't exist", async () => {
    expect(await describeGameForAgents(db, "no-such-game")).toBeNull();
  });

  it("describes a game with its rating on the five-block scale and recent reviews", async () => {
    const game = await insertGame(db, {
      title: "Outer Wilds",
      slug: "outer-wilds",
      summary: "A solar system stuck in a 22-minute time loop.",
      firstReleasedOn: "2019-05-28",
    });
    const ana = await insertUser(db, { handle: "ana" });
    const ben = await insertUser(db, { handle: "ben" });
    await logSave(db, ana.id, {
      gameId: game.id,
      rating: 10,
      review: { body: "Curiosity is the only upgrade.", hasSpoilers: false },
    });
    await logSave(db, ben.id, {
      gameId: game.id,
      rating: 7,
      review: { body: "The ending is that the sun explodes.", hasSpoilers: true },
    });

    const view = await describeGameForAgents(db, "outer-wilds");
    expect(view).toMatchObject({
      slug: "outer-wilds",
      title: "Outer Wilds",
      summary: "A solar system stuck in a 22-minute time loop.",
      releasedOn: "2019-05-28",
      upcoming: false,
      rating: { average: 4.3, count: 2, scale: "0.5-5 blocks" },
      saves: 2,
    });
    expect(view?.reviews).toHaveLength(2);
    const byAuthor = Object.fromEntries((view?.reviews ?? []).map((r) => [r.author, r]));
    expect(byAuthor.ana).toMatchObject({ rating: 5, text: "Curiosity is the only upgrade." });
    // Spoilers stay on memcard.
    expect(byAuthor.ben).toMatchObject({ rating: 3.5, text: null, hasSpoilers: true });

    const md = agentGameMarkdown(view!, "https://thememcard.com");
    expect(md).toMatch(/^# Outer Wilds \(2019\)\n/);
    expect(md).toContain("- **memcard rating:** 4.3 / 5 from 2 ratings");
    expect(md).toContain("- **Page:** https://thememcard.com/games/outer-wilds");
    expect(md).toContain("**@ana**, 5 / 5");
    expect(md).toContain("_Contains spoilers; read it on memcard._");
    expect(md).not.toContain("sun explodes");
  });

  it("says when a game to come is out, as far as it's known", async () => {
    const describeAs = async (slug: string, firstReleasedOn: string) => {
      await insertGame(db, { slug, title: slug, firstReleasedOn });
      const view = (await describeGameForAgents(db, slug))!;
      return [view.releasedOn, view.upcoming, agentGameMarkdown(view, "https://x.test")] as const;
    };
    const [day, dayToCome, dayFacts] = await describeAs("exact", "2999-03-26");
    expect([day, dayToCome]).toEqual(["2999-03-26", true]);
    expect(dayFacts).toContain("- **Comes out:** 2999-03-26");
    const [year, yearToCome, yearFacts] = await describeAs("vague", "2999-12-31");
    expect([year, yearToCome]).toEqual(["2999", true]);
    expect(yearFacts).toContain("- **Comes out:** 2999\n");
    expect((await describeAs("old", "1998-01-01")).slice(0, 2)).toEqual(["1998", false]);
  });

  it("says which series a game is in, the closest first", async () => {
    const [odyssey, galaxy, kart] = await Promise.all(
      ["Odyssey", "Galaxy", "Kart"].map((title) => insertGame(db, { title, slug: title })),
    );
    for (const [name, games] of [
      ["Mario", [odyssey, galaxy, kart]],
      ["Super Mario", [odyssey, galaxy]],
    ] as const) {
      const [made] = await db.insert(series).values({ slug: name, name }).returning();
      await db
        .insert(gameSeries)
        .values(games.map((game) => ({ gameId: game!.id, seriesId: made!.id })));
    }
    const view = (await describeGameForAgents(db, "Odyssey"))!;
    expect(view.series).toEqual(["Super Mario", "Mario"]);
    expect(agentGameMarkdown(view, "https://x.test")).toContain("- **Series:** Super Mario, Mario");
  });

  it("says when a game has no ratings yet and shortens long reviews", async () => {
    const game = await insertGame(db, { title: "Quiet Game", slug: "quiet-game" });
    expect(
      agentGameMarkdown((await describeGameForAgents(db, "quiet-game"))!, "https://x.test"),
    ).toContain("- **memcard rating:** not rated yet");
    const writer = await insertUser(db, { handle: "longwinded" });
    await logSave(db, writer.id, {
      gameId: game.id,
      rating: 6,
      review: { body: `${"words ".repeat(300)}end`, hasSpoilers: false },
    });
    const [review] = (await describeGameForAgents(db, "quiet-game"))?.reviews ?? [];
    expect(review?.text?.length).toBeLessThanOrEqual(601);
    expect(review?.text?.endsWith("…")).toBe(true);
  });
});

import { games as gamesTable, listItems } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addToList,
  createList,
  deleteList,
  exportAccountData,
  getList,
  getListsForGame,
  listListsWithGame,
  listSitemapLists,
  listUserLists,
  MAX_LIST_ITEMS,
  moveListItem,
  removeFromList,
  setListItemNote,
  updateList,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

const titles = async (listId: string) =>
  (await getList(db, listId))?.items.map((item) => `${item.position}:${item.title}`);

async function listOf(userId: string, names: string[]) {
  const list = await createList(db, userId, { title: "Best roguelikes", ranked: true });
  const games = [];
  for (const title of names) {
    const game = await insertGame(db, { title });
    await addToList(db, userId, list.id, game.id);
    games.push(game);
  }
  return { list, games };
}

describe("lists", () => {
  it("keeps games in order, without gaps, as they're added, moved and removed", async () => {
    const ana = await insertUser(db);
    const { list, games } = await listOf(ana.id, ["Hades", "Dead Cells", "Balatro", "Spelunky"]);
    const [hades, deadCells, balatro, spelunky] = games;
    expect(await titles(list.id)).toEqual(["1:Hades", "2:Dead Cells", "3:Balatro", "4:Spelunky"]);

    await moveListItem(db, ana.id, list.id, spelunky!.id, 1);
    expect(await titles(list.id)).toEqual(["1:Spelunky", "2:Hades", "3:Dead Cells", "4:Balatro"]);
    await moveListItem(db, ana.id, list.id, hades!.id, 3);
    expect(await titles(list.id)).toEqual(["1:Spelunky", "2:Dead Cells", "3:Hades", "4:Balatro"]);
    // Past the ends stops at the ends.
    await moveListItem(db, ana.id, list.id, deadCells!.id, 99);
    expect(await titles(list.id)).toEqual(["1:Spelunky", "2:Hades", "3:Balatro", "4:Dead Cells"]);
    await moveListItem(db, ana.id, list.id, deadCells!.id, 0);
    expect(await titles(list.id)).toEqual(["1:Dead Cells", "2:Spelunky", "3:Hades", "4:Balatro"]);

    await removeFromList(db, ana.id, list.id, spelunky!.id);
    await removeFromList(db, ana.id, list.id, spelunky!.id); // twice is harmless
    expect(await titles(list.id)).toEqual(["1:Dead Cells", "2:Hades", "3:Balatro"]);

    // Adding one that's there already changes nothing.
    await addToList(db, ana.id, list.id, balatro!.id);
    expect(await titles(list.id)).toEqual(["1:Dead Cells", "2:Hades", "3:Balatro"]);
  });

  it("closes the gap a game deleted from the catalogue leaves, on the next edit", async () => {
    const ana = await insertUser(db);
    const { list, games } = await listOf(ana.id, ["A", "B", "C", "D"]);
    await db.delete(gamesTable).where(eq(gamesTable.id, games[1]!.id));
    expect(await titles(list.id)).toEqual(["1:A", "3:C", "4:D"]);
    const e = await insertGame(db, { title: "E" });
    await addToList(db, ana.id, list.id, e.id);
    expect(await titles(list.id)).toEqual(["1:A", "2:C", "3:D", "4:E"]);
  });

  it("only lets the owner change a list", async () => {
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    const { list, games } = await listOf(ana.id, ["Hades"]);
    const other = await insertGame(db);
    const forbidden = { code: "forbidden" };
    await expect(addToList(db, ben.id, list.id, other.id)).rejects.toMatchObject(forbidden);
    await expect(removeFromList(db, ben.id, list.id, games[0]!.id)).rejects.toMatchObject(
      forbidden,
    );
    await expect(moveListItem(db, ben.id, list.id, games[0]!.id, 1)).rejects.toMatchObject(
      forbidden,
    );
    await expect(
      updateList(db, ben.id, list.id, { title: "Mine now", ranked: false }),
    ).rejects.toMatchObject(forbidden);
    await expect(deleteList(db, ben.id, list.id)).rejects.toMatchObject(forbidden);
    await expect(setListItemNote(db, ben.id, list.id, games[0]!.id, "Hi")).rejects.toMatchObject(
      forbidden,
    );
    // Malformed ids are simply not found.
    await expect(addToList(db, ana.id, "nope", other.id)).rejects.toMatchObject({
      code: "not_found",
    });
    await expect(addToList(db, ana.id, list.id, "nope")).rejects.toMatchObject({
      code: "not_found",
    });
    expect(await getList(db, "nope")).toBeNull();
  });

  it("validates names and notes, and edits them", async () => {
    const ana = await insertUser(db);
    await expect(createList(db, ana.id, { title: "   " })).rejects.toMatchObject({
      code: "invalid",
      fields: { title: "Give the shelf a name" },
    });
    const { list, games } = await listOf(ana.id, ["Hades"]);
    await updateList(db, ana.id, list.id, {
      title: "  Runs I loved ",
      description: "Roguelikes that stuck.",
      ranked: false,
    });
    await setListItemNote(db, ana.id, list.id, games[0]!.id, " The one that got me into it. ");
    await expect(
      setListItemNote(db, ana.id, list.id, games[0]!.id, "x".repeat(281)),
    ).rejects.toMatchObject({ code: "invalid" });
    const saved = await getList(db, list.id);
    expect(saved).toMatchObject({
      title: "Runs I loved",
      description: "Roguelikes that stuck.",
      ranked: false,
      owner: { id: ana.id },
    });
    expect(saved?.items[0]?.note).toBe("The one that got me into it.");
  });

  it("caps how many games a list holds", async () => {
    const ana = await insertUser(db);
    const list = await createList(db, ana.id, { title: "Everything" });
    const many = await Promise.all(
      Array.from({ length: MAX_LIST_ITEMS }, (_, i) => insertGame(db, { title: `Game ${i}` })),
    );
    await db
      .insert(listItems)
      .values(many.map((game, i) => ({ listId: list.id, gameId: game.id, position: i + 1 })));
    const extra = await insertGame(db);
    await expect(addToList(db, ana.id, list.id, extra.id)).rejects.toMatchObject({
      code: "conflict",
    });
  });

  it("starts a list with a game, and tells a game's page which lists hold it", async () => {
    const ana = await insertUser(db);
    const ben = await insertUser(db, { name: "Ben" });
    const hades = await insertGame(db, { title: "Hades" });
    const withHades = await createList(db, ana.id, { title: "Greek myths" }, hades.id);
    const without = await createList(db, ana.id, { title: "Cozy" });
    await createList(db, ben.id, { title: "Ben's best" }, hades.id);

    expect(await titles(withHades.id)).toEqual(["1:Hades"]);
    const mine = await getListsForGame(db, ana.id, hades.id);
    expect(mine.map((l) => [l.title, l.has]).sort()).toEqual([
      ["Cozy", false],
      ["Greek myths", true],
    ]);
    const featuring = await listListsWithGame(db, hades.id);
    expect(featuring.map((l) => l.title).sort()).toEqual(["Ben's best", "Greek myths"]);
    expect(featuring.find((l) => l.title === "Ben's best")).toMatchObject({
      owner: { name: "Ben" },
      count: 1,
    });
    expect(without.id).toBeTruthy();
  });

  it("lists a player's lists with their size and first four covers, newest change first", async () => {
    const ana = await insertUser(db);
    const { list: older } = await listOf(ana.id, ["A", "B", "C", "D", "E"]);
    const newer = await createList(db, ana.id, { title: "Empty for now" });
    const lists = await listUserLists(db, ana.id);
    expect(lists.map((l) => [l.title, l.count, l.games.length])).toEqual([
      ["Empty for now", 0, 0],
      ["Best roguelikes", 5, 4],
    ]);
    expect(lists[1]?.games.map((g) => g.title)).toEqual(["A", "B", "C", "D"]);

    // Only lists with games go in the sitemap.
    expect((await listSitemapLists(db)).map((l) => l.id)).toEqual([older.id]);

    await deleteList(db, ana.id, newer.id);
    expect(await listUserLists(db, ana.id)).toHaveLength(1);
    // Deleting a list takes its items with it.
    await deleteList(db, ana.id, older.id);
    expect(await db.select().from(listItems).where(eq(listItems.listId, older.id))).toEqual([]);
  });

  it("goes in the player's data export", async () => {
    const ana = await insertUser(db);
    const { list, games } = await listOf(ana.id, ["Hades", "Balatro"]);
    await setListItemNote(db, ana.id, list.id, games[1]!.id, "Jokers forever.");
    const data = await exportAccountData(db, ana.id);
    expect(data.lists).toEqual([
      {
        title: "Best roguelikes",
        description: "",
        ranked: true,
        hiddenByModerators: false,
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
        games: [
          { position: 1, game: { title: "Hades", slug: games[0]!.slug }, note: "" },
          {
            position: 2,
            game: { title: "Balatro", slug: games[1]!.slug },
            note: "Jokers forever.",
          },
        ],
      },
    ]);
  });
});

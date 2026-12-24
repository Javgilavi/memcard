import { games as gamesTable, listItems, lists as listsTable } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  addComment,
  addToList,
  type BrowseShelvesInput,
  blockUser,
  browseShelves,
  createList,
  deleteList,
  exportAccountData,
  follow,
  getList,
  getListLikes,
  getListsForGame,
  likeList,
  listInbox,
  listListsWithGame,
  listMoreLists,
  listRecentShelves,
  listSitemapLists,
  listUserLists,
  MAX_LIST_ITEMS,
  moveListItem,
  removeFromList,
  reportShelf,
  SHELVES_PER_PAGE,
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

  it("suggests a player's other lists: the last three changed that anyone can see", async () => {
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    const { list } = await listOf(ana.id, ["Hades"]);
    await listOf(ben.id, ["Celeste"]);
    expect(await listMoreLists(db, { id: list.id, owner: ana })).toEqual([]);
    for (const title of ["First", "Second", "Third", "Fourth"]) {
      const more = await listOf(ana.id, [title]);
      await updateList(db, ana.id, more.list.id, { title });
    }
    const secret = await listOf(ana.id, ["Tetris"]);
    await updateList(db, ana.id, secret.list.id, { title: "Secret", isPrivate: true });
    await createList(db, ana.id, { title: "Empty for now" });
    const more = await listMoreLists(db, { id: list.id, owner: ana });
    expect(more.map((l) => [l.title, l.games.map((game) => game.title)])).toEqual([
      ["Fourth", ["Fourth"]],
      ["Third", ["Third"]],
      ["Second", ["Second"]],
    ]);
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
        private: false,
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

describe("private lists", () => {
  it("are their owner's alone, everywhere a list shows, until they're public again", async () => {
    const ana = await insertUser(db);
    const ben = await insertUser(db);
    const { list, games } = await listOf(ana.id, ["Hades"]);
    await likeList(db, ben.id, list.id);
    await addComment(db, ben.id, { listId: list.id }, { body: "No Spelunky?" });
    // Ana answers, which tells Ben.
    await addComment(db, ana.id, { listId: list.id }, { body: "It's coming." });
    const inbox = async (userId: string) =>
      (await listInbox(db, userId, { community: false })).map((item) => item.kind);
    expect(await inbox(ben.id)).toEqual(["shelf_comment_reply"]);

    await updateList(db, ana.id, list.id, { title: "Secret ranking", isPrivate: true });
    expect(await getList(db, list.id, ana.id)).toMatchObject({
      title: "Secret ranking",
      isPrivate: true,
      items: [{ title: "Hades" }],
    });
    expect(await listUserLists(db, ana.id, ana.id)).toMatchObject([{ isPrivate: true, count: 1 }]);
    expect(await getListsForGame(db, ana.id, games[0]!.id)).toMatchObject([{ has: true }]);
    for (const viewer of [undefined, ben.id]) {
      expect(await getList(db, list.id, viewer)).toBeNull();
      expect(await listUserLists(db, ana.id, viewer)).toEqual([]);
      expect(await listListsWithGame(db, games[0]!.id, { viewerId: viewer })).toEqual([]);
      expect((await browseShelves(db, {}, viewer)).shelves).toEqual([]);
      expect(await listRecentShelves(db, 6, viewer)).toEqual([]);
    }
    expect(await listSitemapLists(db)).toEqual([]);

    // Nothing to like, comment on or report, and nothing in Ben's inbox to lead there.
    const gone = { code: "not_found" };
    await expect(likeList(db, ben.id, list.id)).rejects.toMatchObject(gone);
    await expect(
      addComment(db, ben.id, { listId: list.id }, { body: "Hello?" }),
    ).rejects.toMatchObject(gone);
    await expect(reportShelf(db, ben.id, list.id, { reason: "spam" })).rejects.toMatchObject(gone);
    expect(await inbox(ben.id)).toEqual([]);

    // Ben's own data keeps what Ben did there, but not the list's new name.
    const bens = await exportAccountData(db, ben.id);
    expect(bens.likedShelves).toMatchObject([{ shelf: { id: list.id, title: null } }]);
    expect(bens.comments).toMatchObject([{ body: "No Spelunky?", shelf: { title: null } }]);
    const anas = await exportAccountData(db, ana.id);
    expect(anas.lists).toMatchObject([{ title: "Secret ranking", private: true }]);
    expect(anas.comments).toMatchObject([{ shelf: { title: "Secret ranking" } }]);

    await updateList(db, ana.id, list.id, { title: "Best roguelikes", isPrivate: false });
    expect(await getList(db, list.id)).toMatchObject({ title: "Best roguelikes" });
    expect(await getListLikes(db, list.id, ben.id)).toEqual({ count: 1, liked: true });
    expect(await inbox(ben.id)).toEqual(["shelf_comment_reply"]);
  });

  it("stay private when an edit doesn't say", async () => {
    const ana = await insertUser(db);
    const list = await createList(db, ana.id, { title: "Mine", isPrivate: true });
    await updateList(db, ana.id, list.id, { title: "Still mine" });
    expect(await getList(db, list.id)).toBeNull();
    expect(await getList(db, list.id, ana.id)).toMatchObject({ title: "Still mine" });
  });
});

describe("browseShelves", () => {
  const names = async (input?: BrowseShelvesInput, viewerId?: string) =>
    (await browseShelves(db, input, viewerId)).shelves.map((shelf) => shelf.title);
  const changed = (list: { id: string }, daysAgo: number) =>
    db
      .update(listsTable)
      .set({ updatedAt: new Date(Date.now() - daysAgo * 86_400_000) })
      .where(eq(listsTable.id, list.id));

  it("shows everyone's lists with games: most liked, latest, or by people you follow", async () => {
    const [ana, ben, cleo] = [
      await insertUser(db, { name: "Ana" }),
      await insertUser(db),
      await insertUser(db),
    ];
    const hades = await insertGame(db, { title: "Hades" });
    const celeste = await insertGame(db, { title: "Celeste" });
    await createList(db, ana.id, { title: "Nothing here yet" });
    const liked = await createList(db, ana.id, { title: "Roguelikes" }, hades.id);
    const latest = await createList(db, ben.id, { title: "Climbing" }, celeste.id);
    const older = await createList(db, ben.id, { title: "All time" }, hades.id);
    await addToList(db, ben.id, older.id, celeste.id);
    await changed(liked, 3);
    await changed(older, 2);
    await changed(latest, 1);
    await likeList(db, cleo.id, liked.id);

    expect(await names()).toEqual(["Roguelikes", "Climbing", "All time"]);
    expect(await names({ sort: "recent" })).toEqual(["Climbing", "All time", "Roguelikes"]);
    expect((await browseShelves(db)).shelves[0]).toMatchObject({
      count: 1,
      likes: 1,
      comments: 0,
      owner: { handle: ana.handle, name: "Ana" },
      games: [{ title: "Hades" }],
    });

    await follow(db, cleo.id, ben.id);
    expect(await names({ sort: "recent", following: true }, cleo.id)).toEqual([
      "Climbing",
      "All time",
    ]);
    // Visitors follow nobody.
    expect(await names({ following: true })).toEqual([]);

    // Blocking works both ways.
    await blockUser(db, ana.id, cleo.id);
    expect(await names({}, cleo.id)).toEqual(["Climbing", "All time"]);
    expect(await names({}, ana.id)).toHaveLength(3);
  });

  it("finds lists by their name or a game on them", async () => {
    const ana = await insertUser(db);
    const hollow = await insertGame(db, { title: "Hollow Knight" });
    const hades = await insertGame(db, { title: "Hades" });
    await createList(db, ana.id, { title: "100% finished" }, hollow.id);
    await createList(db, ana.id, { title: "Knights and dragons" }, hades.id);

    expect((await names({ query: " KNIGHT " })).sort()).toEqual([
      "100% finished",
      "Knights and dragons",
    ]);
    expect(await names({ query: "hades" })).toEqual(["Knights and dragons"]);
    // Signs with a meaning in patterns are just signs.
    expect(await names({ query: "100%" })).toEqual(["100% finished"]);
    expect(await names({ query: "%_\\" })).toEqual([]);
  });

  it("goes a page at a time", async () => {
    const ana = await insertUser(db);
    const game = await insertGame(db);
    const rows = await db
      .insert(listsTable)
      .values(
        Array.from({ length: SHELVES_PER_PAGE + 2 }, (_, i) => ({
          userId: ana.id,
          title: `Shelf ${i}`,
          updatedAt: new Date(Date.UTC(2026, 0, 60 - i)),
        })),
      )
      .returning({ id: listsTable.id });
    await db
      .insert(listItems)
      .values(rows.map((row) => ({ listId: row.id, gameId: game.id, position: 1 })));

    const first = await browseShelves(db, { sort: "recent" });
    expect(first.shelves).toHaveLength(SHELVES_PER_PAGE);
    expect(first.shelves[0]?.title).toBe("Shelf 0");
    expect(first.hasMore).toBe(true);
    const second = await browseShelves(db, { sort: "recent", page: 2 });
    expect(second.shelves.map((s) => s.title)).toEqual([
      `Shelf ${SHELVES_PER_PAGE}`,
      `Shelf ${SHELVES_PER_PAGE + 1}`,
    ]);
    expect(second.hasMore).toBe(false);
    // Nonsense from an address is the first page.
    expect((await browseShelves(db, { sort: "recent", page: Number.NaN })).shelves[0]?.title).toBe(
      "Shelf 0",
    );
  });
});

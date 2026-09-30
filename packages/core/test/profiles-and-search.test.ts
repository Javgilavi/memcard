import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  CoreError,
  formatBlocks,
  getProfileByHandle,
  handleFromText,
  resolveNewHandle,
  searchGames,
  setSlots,
  updateProfile,
} from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

describe("searchGames", () => {
  it("finds exact, prefix and misspelled titles", async () => {
    await insertGame(db, { title: "Hollow Knight", popularity: 10 });
    await insertGame(db, { title: "Hollow Knight: Silksong", popularity: 5 });
    await insertGame(db, { title: "Hades", popularity: 20 });

    expect((await searchGames(db, "hollow knight"))[0]?.title).toBe("Hollow Knight");
    expect((await searchGames(db, "silksong")).map((g) => g.title)).toEqual([
      "Hollow Knight: Silksong",
    ]);
    expect((await searchGames(db, "holow knigt"))[0]?.title).toBe("Hollow Knight");
    expect(await searchGames(db, "   ")).toEqual([]);
  });

  it("treats % and _ literally", async () => {
    await insertGame(db, { title: "100% Orange Juice" });
    await insertGame(db, { title: "Other" });
    expect((await searchGames(db, "100%")).map((g) => g.title)).toEqual(["100% Orange Juice"]);
  });
});

describe("profiles", () => {
  it("finds a profile by handle case-insensitively, with slots in order", async () => {
    const user = await insertUser(db, { handle: "ana" });
    const a = await insertGame(db);
    const b = await insertGame(db);
    await setSlots(db, user.id, [b.id, null, a.id]);

    const profile = await getProfileByHandle(db, "ANA");
    expect(profile?.slots.map((s) => [s.position, s.id])).toEqual([
      [1, b.id],
      [3, a.id],
    ]);
  });

  it("rejects the same game in two slots", async () => {
    const user = await insertUser(db);
    const a = await insertGame(db);
    await expect(setSlots(db, user.id, [a.id, a.id])).rejects.toBeInstanceOf(CoreError);
  });

  it("refuses a taken or reserved handle", async () => {
    await insertUser(db, { handle: "taken" });
    const user = await insertUser(db, { handle: "mine" });
    await expect(updateProfile(db, user.id, { name: "Me", handle: "Taken" })).rejects.toMatchObject(
      {
        code: "conflict",
      },
    );
    await expect(
      updateProfile(db, user.id, { name: "Me", handle: "settings" }),
    ).rejects.toMatchObject({ code: "invalid" });
    await updateProfile(db, user.id, { name: "Me", handle: "Mine_2", bio: "hi" });
    expect((await getProfileByHandle(db, "mine_2"))?.bio).toBe("hi");
  });

  it("derives a free handle from an email", async () => {
    await insertUser(db, { handle: "joe" });
    expect(handleFromText("Joé Smith@example.com")).toBe("joesmith");
    expect(await resolveNewHandle(db, undefined, "joe@example.com")).toBe("joe2");
  });
});

describe("formatBlocks", () => {
  it("formats half blocks", () => {
    expect(formatBlocks(1)).toBe("½");
    expect(formatBlocks(9)).toBe("4½");
    expect(formatBlocks(10)).toBe("5");
  });
});

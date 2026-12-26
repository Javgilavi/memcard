import { gameLinks } from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  CoreError,
  formatBlocks,
  getProfileByHandle,
  handleFromText,
  linkedGame,
  normalizeSearchText,
  readLink,
  resolveNewHandle,
  searchGames,
  setSlots,
  steamPage,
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

  it("finds a whole series, games without cover art too, best-known first", async () => {
    await insertGame(db, { title: "The Legend of Zelda: Breath of the Wild", popularity: 98 });
    await insertGame(db, { title: "The Legend of Zelda: Ocarina of Time", coverUrl: null });
    await insertGame(db, { title: "Zelda II: The Adventure of Link", coverUrl: null });
    await insertGame(db, {
      title: "The Legend of Zelda: Breath of the Wild – The Champions' Ballad",
      kind: "dlc",
    });
    await insertGame(db, { title: "Celeste", popularity: 50 });

    expect((await searchGames(db, "zelda")).map((g) => g.title)).toEqual([
      "The Legend of Zelda: Breath of the Wild",
      // Main games without art come after those with it (one starting with the
      // query first), and before DLC.
      "Zelda II: The Adventure of Link",
      "The Legend of Zelda: Ocarina of Time",
      "The Legend of Zelda: Breath of the Wild – The Champions' Ballad",
    ]);
  });

  it("matches words in any order, ignoring punctuation and accents", async () => {
    await insertGame(db, { title: "The Legend of Zelda: Breath of the Wild" });
    await insertGame(db, { title: "Pokémon Red" });
    await insertGame(db, { title: "Tom Clancy's Rainbow Six Siege" });
    await insertGame(db, { title: "Ori and the Will of the Wisps" });

    const first = async (q: string) => (await searchGames(db, q))[0]?.title;
    expect(await first("zelda breath")).toBe("The Legend of Zelda: Breath of the Wild");
    expect(await first("breath of the wild zelda")).toBe("The Legend of Zelda: Breath of the Wild");
    expect(await first("pokemon red")).toBe("Pokémon Red");
    expect(await first("POKÉMON")).toBe("Pokémon Red");
    expect(await first("clancys rainbow")).toBe("Tom Clancy's Rainbow Six Siege");
    expect(await first("ori will wisps")).toBe("Ori and the Will of the Wisps");
  });

  it("matches one- or two-letter words only at the start of a word", async () => {
    await insertGame(db, { title: "Final Fantasy X", popularity: 1 });
    await insertGame(db, { title: "Xenoblade Chronicles", popularity: 2 });
    await insertGame(db, { title: "Max Payne", popularity: 3 });

    const titles = async (q: string) => (await searchGames(db, q)).map((g) => g.title);
    expect(await titles("x")).toEqual(["Xenoblade Chronicles", "Final Fantasy X"]);
    expect(await titles("final fantasy x")).toEqual(["Final Fantasy X"]);
  });

  it("folds titles in core exactly as the database's search index does", async () => {
    const titles = [
      "Pokémon: Let’s Go, Pikachu!",
      "Tom Clancy's Ghost Recon® Wildlands™",
      "ÖÖÖ — Ångström…Ñandú · Łódź",
      "Hollow Knight: Silksong",
      "  100% Orange   Juice ",
      "ファイナルファンタジーVII",
      "S.T.A.L.K.E.R.: Shadow of Chornobyl",
    ];
    const rows = await db.execute<{ t: string }>(
      sql`select memcard_search_text(t) as t
            from jsonb_array_elements_text(${JSON.stringify(titles)}::jsonb) with ordinality as x(t, i)
           order by i`,
    );
    expect(rows.map((r) => r.t)).toEqual(titles.map(normalizeSearchText));
  });

  it("finds the game of a link, by its page on Steam or by its name in the address", async () => {
    const hades = await insertGame(db, { title: "Hades", popularity: 20 });
    await insertGame(db, { title: "Hades II", popularity: 30 });
    await insertGame(db, { title: "Disco Elysium: The Final Cut" });
    const page = "https://store.steampowered.com/app/1145360/";
    await db.insert(gameLinks).values({ gameId: hades.id, kind: "steam", url: page });

    const titles = async (q: string) => (await searchGames(db, q)).map((g) => g.title);
    expect(await titles(page)).toEqual(["Hades"]);
    expect(await titles("Look: https://store.steampowered.com/app/1145360/Hades/?l=es")).toEqual([
      "Hades",
    ]);
    expect(await titles("https://s.team/a/1145360")).toEqual(["Hades"]);
    // A page of Steam's we don't know still says what it's called.
    const unknown = await titles("https://store.steampowered.com/app/1145350/Hades_II/");
    expect(unknown[0]).toBe("Hades II");
    expect(await titles("https://www.gog.com/en/game/disco_elysium_the_final_cut")).toEqual([
      "Disco Elysium: The Final Cut",
    ]);
    expect(await titles("https://store.steampowered.com/app/999")).toEqual([]);
  });

  it("knows the game a link leads to, unless two are called the same", async () => {
    const old = await insertGame(db, { title: "Resident Evil 4", popularity: 9 });
    await insertGame(db, { title: "Resident Evil 4", popularity: 30 });
    const hades = await insertGame(db, { title: "Hades" });
    await insertGame(db, { title: "Hades II" });
    const page = steamPage(254700);
    await db.insert(gameLinks).values({ gameId: old.id, kind: "steam", url: page });

    const leadsTo = async (text: string) => {
      const link = readLink(text);
      return link && linkedGame(link, await searchGames(db, text))?.slug;
    };
    expect(await leadsTo("https://www.gog.com/en/game/hades")).toBe(hades.slug);
    expect(await leadsTo(page)).toBe(old.slug);
    expect(await leadsTo("https://www.gog.com/en/game/resident_evil_4")).toBeUndefined();
    expect(await leadsTo("https://www.gog.com/en/game/hades_original_soundtrack")).toBeUndefined();
    expect(await leadsTo("https://www.gog.com/")).toBeUndefined();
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

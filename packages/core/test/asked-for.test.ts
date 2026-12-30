import { describe, expect, it } from "vitest";
import { readAskedList, readGamesLike } from "../src/index.ts";

const named = (...names: [string, string][]) => names.map(([slug, name]) => ({ slug, name }));
const filters = {
  platforms: named(
    ["win", "PC (Microsoft Windows)"],
    ["ps", "PlayStation"],
    ["ps2", "PlayStation 2"],
    ["ps4--1", "PlayStation 4"],
    ["n64", "Nintendo 64"],
    ["series-x-s", "Xbox Series X|S"],
    ["snes", "Super Nintendo Entertainment System"],
    ["arcade", "Arcade"],
  ),
  genres: named(
    ["role-playing-rpg", "Role-playing (RPG)"],
    ["real-time-strategy-rts", "Real Time Strategy (RTS)"],
    ["hack-and-slash-beat-em-up", "Hack and slash/Beat 'em up"],
    ["card-and-board-game", "Card & Board Game"],
    ["strategy", "Strategy"],
    ["shooter", "Shooter"],
    ["platform", "Platform"],
    ["puzzle", "Puzzle"],
    ["arcade", "Arcade"],
  ),
  tags: named(
    ["open-world", "Open world"],
    ["co-op", "Co-op"],
    ["split-screen", "Split screen"],
    ["horror", "Horror"],
    ["roguelike", "Roguelike"],
    ["turn-based", "Turn-based"],
  ),
};
const read = (query: string) => {
  const list = readAskedList(query, filters);
  if (!list) return null;
  const { names: _, ...slugs } = list;
  return slugs;
};

describe("a search for a kind of game", () => {
  it("finds a console, a genre or a label by its name and by what people call it", () => {
    expect(read("nintendo 64")).toEqual({ platform: "n64" });
    expect(read("N64 games")).toEqual({ platform: "n64" });
    expect(read("super nintendo")).toEqual({ platform: "snes" });
    expect(read("Xbox Series X")).toEqual({ platform: "series-x-s" });
    expect(read("games for PC")).toEqual({ platform: "win" });
    expect(read("RPGs")).toEqual({ genre: "role-playing-rpg" });
    expect(read("rts")).toEqual({ genre: "real-time-strategy-rts" });
    expect(read("beat 'em up")).toEqual({ genre: "hack-and-slash-beat-em-up" });
    expect(read("board games")).toEqual({ genre: "card-and-board-game" });
    expect(read("roguelites")).toEqual({ tag: "roguelike" });
    // Both a genre and a machine.
    expect(read("arcade")).toEqual({ genre: "arcade" });
  });

  it("puts them together, one of each kind, the longest name first", () => {
    expect(read("open world rpg on ps4")).toEqual({
      tag: "open-world",
      genre: "role-playing-rpg",
      platform: "ps4--1",
    });
    expect(read("the best co-op horror games")).toBeNull();
    expect(read("horror games for the playstation 2")).toEqual({ tag: "horror", platform: "ps2" });
    expect(read("turn based strategy")).toEqual({ tag: "turn-based", genre: "strategy" });
    expect(read("local co-op platformers")).toEqual({ tag: "split-screen", genre: "platform" });
    expect(readAskedList("rpgs for pc", filters)?.names).toEqual([
      "Role-playing (RPG)",
      "PC (Microsoft Windows)",
    ]);
  });

  it("leaves titles alone, and what says nothing", () => {
    for (const title of [
      "Puzzle Quest",
      "Hades",
      "Silent Hill 2",
      "Shooter McGavin",
      "the game",
      "",
      "™",
      "ps2 ps4",
    ])
      expect(read(title), title).toBeNull();
  });
});

describe("a search for games like another", () => {
  it("knows which one", () => {
    expect(readGamesLike("games like Hades")).toBe("Hades");
    expect(readGamesLike(" Best games similar to  Stardew Valley ")).toBe("Stardew Valley");
    expect(readGamesLike("something like Portal 2")).toBe("Portal 2");
  });

  it("isn't about games with those words in their title", () => {
    for (const title of ["Like a Dragon: Infinite Wealth", "Hades", "games like", "Game"])
      expect(readGamesLike(title), title).toBeNull();
  });
});

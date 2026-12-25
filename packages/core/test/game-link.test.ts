import { describe, expect, it } from "vitest";
import { readLink } from "../src/index.ts";

describe("a pasted link", () => {
  it("to Steam says which game it is, wherever it was copied", () => {
    for (const link of [
      "https://store.steampowered.com/app/1145360",
      "store.steampowered.com/app/1145360/Hades/",
      "https://store.steampowered.com/agecheck/app/1145360/",
      "https://steamcommunity.com/app/1145360/discussions/",
      "https://steamcommunity.com/games/1145360",
      "https://steamdb.info/app/1145360/",
      "https://s.team/a/1145360",
      "steam://store/1145360",
      "Check out Hades on Steam! https://store.steampowered.com/app/1145360/Hades/?l=spanish",
    ])
      expect(readLink(link)?.steamId, link).toBe("1145360");
  });

  it("to anywhere else says what the game is called", () => {
    for (const [link, words] of [
      [
        "https://store.steampowered.com/app/292030/The_Witcher_3_Wild_Hunt/",
        "The Witcher 3 Wild Hunt",
      ],
      ["https://store.epicgames.com/en-US/p/hades-ii-4b2f1c", "hades ii"],
      ["https://store.epicgames.com/es-ES/p/alan-wake-2", "alan wake 2"],
      ["https://www.epicgames.com/store/es-ES/p/hades/home", "hades"],
      ["https://www.gog.com/en/game/disco_elysium", "disco elysium"],
      ["https://www.nintendo.com/us/store/products/hades-switch/", "hades"],
      ["https://www.nintendo.com/es-es/Juegos/Programas-descargables/Hades-1828137.html", "Hades"],
      ["https://www.xbox.com/en-US/games/store/hades/9P8DL6W0JBPB", "hades"],
      ["https://en.wikipedia.org/wiki/Hades_(video_game)", "Hades"],
      ["https://es.wikipedia.org/wiki/Pok%C3%A9mon_Rojo_y_Azul", "Pokémon Rojo y Azul"],
      ["https://www.igdb.com/games/hades--1", "hades"],
      ["https://www.metacritic.com/game/hades/critic-reviews/", "hades"],
      ["https://supergiantgames.itch.io/hades#reviews", "hades"],
      ["https://example.com/games/football-manager-2024", "football manager 2024"],
      ["https://example.com/games/battlefront2", "battlefront2"],
      ["https://example.com/games/facade", "facade"],
      // These don't say.
      ["https://store.playstation.com/en-us/concept/10000649", ""],
      ["https://store.playstation.com/en-us/product/UP2125-CUSA27097_00-HADES0000000000", ""],
      ["https://www.youtube.com/watch?v=Bz8l935Bv0Y", ""],
      ["https://store.steampowered.com/", ""],
      ["https://example.com/%E0%A4%A", "%E0%A4%A"],
    ] as const)
      expect(readLink(link)?.words, link).toBe(words);
  });

  it("whose address doesn't say is called what the page was", () => {
    for (const [title, words] of [
      ["Save 50% on Hades on Steam", "Hades"],
      ["Hades on Steam", "Hades"],
      ["Buy Hades | Xbox", "Hades"],
      ["Hades | Official PlayStation™Store US", "Hades"],
      ["Hades for Nintendo Switch - Nintendo Official Site", "Hades"],
      ["Hades (video game) - Wikipedia", "Hades"],
      ["Half-Life 2: Episode One", "Half-Life 2: Episode One"],
      ["", ""],
    ] as const)
      expect(readLink("https://example.com/12", title)?.words, title).toBe(words);
    expect(readLink("https://example.com/p/celeste", "Hades | Shop")?.words).toBe("celeste");
  });

  it("isn't there when someone only types", () => {
    for (const text of ["", "hades", "half-life 2", "s.t.a.l.k.e.r.", "steam", "app/1145360"])
      expect(readLink(text), text).toBeNull();
  });

  it("is read at once, however long", () => {
    const start = performance.now();
    for (const piece of ["(", "-", "a-", "-switch", " - ", "https://", "%", "/a"])
      readLink(`https://example.com/x${piece.repeat(50_000)}`, piece.repeat(50_000));
    expect(performance.now() - start).toBeLessThan(200);
  });
});

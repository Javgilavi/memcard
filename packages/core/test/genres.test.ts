import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GENRE_STYLES, sceneFor } from "../src/genres.ts";

/** WCAG 2 relative luminance and contrast ratio. */
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe("scenes for games without a cover", () => {
  const publicDir = fileURLToPath(new URL("../../../apps/web/public", import.meta.url));
  const titles = [
    "Tetris",
    "Clash Royale",
    "Pong",
    "Snake",
    "Lemmings",
    "Zork",
    "Q*bert",
    "Berzerk",
    "Elite",
    "Pitfall!",
    "Doom",
  ];

  it.each([...Object.keys(GENRE_STYLES), "educational", null])(
    "has them for %s",
    (primaryGenre) => {
      const scenes = new Set(titles.map((title) => sceneFor({ title, primaryGenre })));
      // One for each hour of the day, and all of them drawn.
      expect(scenes.size).toBe(3);
      for (const scene of scenes) expect(existsSync(publicDir + scene), scene).toBe(true);
    },
  );

  it("gives a game the same one every time, also when its genre isn't one of ours", () => {
    const game = { title: "Tetris", primaryGenre: "puzzle" };
    expect(sceneFor(game)).toBe(sceneFor({ ...game }));
    expect(sceneFor({ title: "Tetris" })).toMatch(/^\/covers\/scenes\/other-\d\.webp$/);
    expect(sceneFor({ title: "Tetris", primaryGenre: "constructor" })).toMatch(/other-\d/);
  });
});

describe("genre card colours", () => {
  it.each(Object.entries(GENRE_STYLES))("%s text meets WCAG AA on its frame", (_slug, style) => {
    expect(contrast(style.frame, style.onFrame)).toBeGreaterThanOrEqual(4.5);
  });
});

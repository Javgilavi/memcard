import { describe, expect, it } from "vitest";
import seed from "../../catalogue/seed/games.json" with { type: "json" };
import { coverOpening, type DailyDraft, draftForDay } from "../src/daily-content.ts";
import { normalizeAnswer } from "../src/index.ts";

const daysFrom = (first: string, count: number) =>
  Array.from({ length: count }, (_, i) =>
    new Date(Date.parse(first) + i * 86_400_000).toISOString().slice(0, 10),
  );
/** What nobody should see twice. */
const about = (draft: DailyDraft) =>
  draft.kind === "cover" ? draft.gameSlug : `${draft.kind} ${normalizeAnswer(draft.answer)}`;

// Every list has gone round at least once by then.
const drafts = daysFrom("2026-12-27", 520).map((day) => ({ day, ...draftForDay(day) }));
const ofKind = <Kind extends DailyDraft["kind"]>(kind: Kind) =>
  drafts.filter((draft): draft is Extract<typeof draft, { kind: Kind }> => draft.kind === kind);

describe("what the daily puzzle asks", () => {
  it("is something new every day until autumn, and the kinds take turns", () => {
    const untilAutumn = drafts.filter(({ day }) => day < "2027-09-15");
    expect(new Set(untilAutumn.map(about)).size).toBe(untilAutumn.length);
    expect(drafts.slice(0, 5).map(({ kind }) => kind)).toEqual([
      "clues",
      "cover",
      "wordle",
      "cover",
      "clues",
    ]);
    // Its cover one day and clues about it on another is fine, but not in the same month.
    const last = new Map<string, number>();
    for (const [i, draft] of untilAutumn.entries()) {
      if (draft.kind === "wordle") continue;
      expect(i - (last.get(draft.gameSlug) ?? -99), draft.gameSlug).toBeGreaterThan(30);
      last.set(draft.gameSlug, i);
    }
    // Days before the lists start have a puzzle too.
    expect(daysFrom("2026-10-04", 3).map((day) => draftForDay(day).kind)).toEqual([
      "clues",
      "cover",
      "wordle",
    ]);
  });

  it("words have five letters", () => {
    for (const { answer } of ofKind("wordle")) expect(answer).toMatch(/^[A-Z]{5}$/);
  });

  it("games are in the curated catalogue, with a cover when that's the puzzle", () => {
    const curated = new Map(seed.games.map((game) => [game.slug, game]));
    for (const draft of drafts) {
      if (draft.kind === "wordle") continue;
      const game = curated.get(draft.gameSlug);
      expect(game, draft.gameSlug).toBeDefined();
      if (draft.kind === "cover") expect(game, draft.gameSlug).not.toHaveProperty("cover", false);
    }
  });

  it("clues are six, all different, and none says the answer", () => {
    for (const { answer, clues, subject } of ofKind("clues")) {
      expect(new Set(clues).size, answer).toBe(6);
      // The last one may come close.
      const said = clues.slice(0, 5).map((clue) => clue.toLowerCase());
      const word = subject === "game" ? answer : (answer.split(" ").at(-1) ?? answer);
      expect(
        said.some((clue) => clue.includes(word.toLowerCase())),
        answer,
      ).toBe(false);
    }
  });

  it("a cover opens part by part, wherever its title is", () => {
    for (const { gameSlug } of ofKind("cover"))
      expect([...coverOpening(gameSlug)].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    // At the top, at the bottom and in the middle: the title's parts come last.
    expect(coverOpening("elden-ring").slice(-2)).toEqual([1, 0]);
    expect(coverOpening("hades-ii").slice(-2)).toEqual([4, 5]);
    expect(coverOpening("hades").slice(-2)).toEqual([3, 2]);
    // One that left the list since its day.
    expect(coverOpening("chrono-trigger")).toHaveLength(6);
  });
});

describe("an answer", () => {
  it.each([
    ["Hades II", "hades 2"],
    ["Dark Souls III", "Dark Souls 3"],
    ["Grand Theft Auto V", "grand theft auto 5"],
    ["The Last of Us Part I", "last of us part 1"],
    ["The Last of Us", "The Last of Us Remastered"],
    ["The Witcher 3: Wild Hunt", "The Witcher 3 Wild Hunt - Game of the Year Edition"],
    ["Age of Empires II: Definitive Edition", "Age of Empires 2"],
    ["Ghost of Tsushima", "Ghost of Tsushima: Director's Cut"],
    ["Ori and the Blind Forest", "Ori & The Blind Forest"],
    ["Baldur's Gate 3", "baldurs gate iii"],
    ["Melinoë", "melinoe"],
    ["Marvel’s Spider-Man", "marvels spiderman"],
    ["NieR:Automata", "Nier Automata"],
    ["A Short Hike", "short hike"],
  ])("%s is also %s", (answer, said) => {
    expect(normalizeAnswer(said)).toBe(normalizeAnswer(answer));
  });

  it.each([
    ["Hades", "Hades II"],
    ["Portal", "Portal 2"],
    ["Half-Life", "Half-Life: Alyx"],
    ["Final Fantasy VII", "Final Fantasy VII Remake"],
    ["Ori and the Blind Forest", "Ori and the Will of the Wisps"],
  ])("%s isn't %s", (answer, said) => {
    expect(normalizeAnswer(said)).not.toBe(normalizeAnswer(answer));
  });

  it("is never left empty", () => {
    for (const said of ["The", "A", "Edition", "V", "2B"])
      expect(normalizeAnswer(said)).not.toBe("");
  });
});

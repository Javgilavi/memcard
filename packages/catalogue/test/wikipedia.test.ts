import { describe, expect, it } from "vitest";
import { fetchWikipediaIntro, trimIntro } from "../src/index.ts";

const URL_ = "https://en.wikipedia.org/wiki/The_Last_of_Us";

/** Wikidata's and Wikipedia's answers, as their APIs give them. */
function fakeWikis(page: object | null, title: string | null = "The Last of Us") {
  const asked: URL[] = [];
  const fetchFn = (async (input: string) => {
    const url = new URL(input);
    asked.push(url);
    if (url.hostname === "www.wikidata.org")
      return Response.json({
        entities: { Q1986744: { sitelinks: title ? { enwiki: { title } } : {} } },
      });
    return Response.json({ query: { pages: [page] } });
  }) as typeof fetch;
  return { fetchFn, asked };
}

describe("Wikipedia introductions", () => {
  it("reads a game's introduction with the article to credit", async () => {
    const { fetchFn, asked } = fakeWikis({
      extract: "The Last of Us is a 2013 action-adventure game.",
      canonicalurl: URL_,
      pageprops: { wikibase_item: "Q1986744" },
    });
    expect(await fetchWikipediaIntro("Q1986744", { fetch: fetchFn })).toEqual({
      text: "The Last of Us is a 2013 action-adventure game.",
      url: URL_,
    });
    expect(asked[1]?.searchParams.get("titles")).toBe("The Last of Us");
  });

  it("has nothing for a game without an article, or whose link is about something else", async () => {
    const none = fakeWikis(null, null);
    expect(await fetchWikipediaIntro("Q1986744", { fetch: none.fetchFn })).toBeNull();
    expect(none.asked).toHaveLength(1);

    const page = { extract: "A series.", canonicalurl: URL_ };
    for (const pageprops of [
      { wikibase_item: "Q1" },
      { wikibase_item: "Q1986744", disambiguation: "" },
      undefined,
    ]) {
      const { fetchFn } = fakeWikis({ ...page, pageprops });
      expect(await fetchWikipediaIntro("Q1986744", { fetch: fetchFn })).toBeNull();
    }
    const missing = fakeWikis({ title: "Gone", missing: true });
    expect(await fetchWikipediaIntro("Q1986744", { fetch: missing.fetchFn })).toBeNull();
  });

  it("asks nothing for an id that isn't one, and reports a failure as a failure", async () => {
    const { fetchFn, asked } = fakeWikis(null);
    expect(await fetchWikipediaIntro("Q1|Q2", { fetch: fetchFn })).toBeNull();
    expect(asked).toHaveLength(0);
    const down = (async () => new Response("busy", { status: 503 })) as unknown as typeof fetch;
    await expect(fetchWikipediaIntro("Q1", { fetch: down })).rejects.toThrow("503");
    const error = (async () => Response.json({ error: { code: "maxlag" } })) as typeof fetch;
    await expect(fetchWikipediaIntro("Q1", { fetch: error })).rejects.toThrow("maxlag");
  });

  it("cuts long introductions at the end of a sentence", () => {
    expect(trimIntro("Ōkami (; ) is a game .\n\nIt is good.")).toBe("Ōkami is a game. It is good.");
    expect(trimIntro("Ico (; lit. mist) is a game.")).toBe("Ico (lit. mist) is a game.");
    // Odd text is tidied in no time, however long.
    const start = performance.now();
    trimIntro(`(${"\t".repeat(200_000)}x`);
    expect(performance.now() - start).toBeLessThan(500);
    const sentence = "It was directed by Dr. Smith and sold well across the world that year. ";
    const cut = trimIntro(sentence.repeat(20));
    expect(cut.length).toBeLessThanOrEqual(700);
    expect(cut.endsWith("that year.")).toBe(true);
    expect(trimIntro("word ".repeat(400))).toMatch(/word…$/);
  });
});

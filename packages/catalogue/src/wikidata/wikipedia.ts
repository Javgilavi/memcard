import { USER_AGENT } from "./provider.ts";

/**
 * A game's introduction from English Wikipedia, for games no store describes.
 * The text is under CC BY-SA 4.0: wherever it shows, credit Wikipedia with a
 * link to the article and to the licence. It's read when a page needs it and
 * never stored as the game's own summary, so a better source still wins.
 */
export interface WikipediaIntro {
  text: string;
  /** The article it comes from. */
  url: string;
}

const MAX_LENGTH = 700;

/** The parts we read of both APIs' answers; any of it may be missing. */
interface Answer {
  error?: { code: string };
  entities?: Record<string, { sitelinks?: { enwiki?: { title?: string } } } | undefined>;
  query?: {
    pages?: {
      extract?: string;
      canonicalurl?: string;
      pageprops?: { wikibase_item?: string; disambiguation?: string };
    }[];
  };
}

/** Null when the game has no article. Throws when Wikipedia can't be reached. */
export async function fetchWikipediaIntro(
  wikidataId: string,
  options: { fetch?: typeof fetch; timeoutMs?: number } = {},
): Promise<WikipediaIntro | null> {
  if (!/^Q\d+$/.test(wikidataId)) return null;
  const get = async (host: string, params: Record<string, string>) => {
    const query = new URLSearchParams({ format: "json", formatversion: "2", ...params });
    const response = await (options.fetch ?? fetch)(`https://${host}/w/api.php?${query}`, {
      headers: { Accept: "application/json", "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(options.timeoutMs ?? 4_000),
    });
    if (!response.ok) throw new Error(`${host} answered ${response.status}`);
    const body = (await response.json()) as Answer;
    // The API reports its own failures (too busy, say) with a 200.
    if (body.error) throw new Error(`${host}: ${body.error.code}`);
    return body;
  };

  const entity = await get("www.wikidata.org", {
    action: "wbgetentities",
    ids: wikidataId,
    props: "sitelinks",
    sitefilter: "enwiki",
  });
  const title = entity.entities?.[wikidataId]?.sitelinks?.enwiki?.title;
  if (!title) return null;

  const result = await get("en.wikipedia.org", {
    action: "query",
    prop: "extracts|info|pageprops",
    titles: title,
    exintro: "1",
    explaintext: "1",
    inprop: "url",
    ppprop: "wikibase_item|disambiguation",
  });
  const page = result.query?.pages?.[0];
  // Only an article about this very game: not a list, a series or a page of namesakes.
  if (page?.pageprops?.wikibase_item !== wikidataId || "disambiguation" in page.pageprops)
    return null;
  const text = trimIntro(page.extract ?? "");
  const url = page.canonicalurl ?? "";
  return text && url.startsWith("https://en.wikipedia.org/") ? { text, url } : null;
}

const ABBREVIATION = /^([A-Z]|Bros|Co|Corp|Dr|Inc|Jr|Ltd|Mr|Mrs|Ms|No|Sr|St|Vol|vs)$/;

/** Whole sentences up to a readable length, without what's left of removed pronunciations. */
export function trimIntro(extract: string) {
  const text = extract
    .replace(/\([;,:\s]*\)/g, "")
    .replace(/\([;,:\s]+/g, "(")
    .replace(/\s+/g, " ")
    // One space at most by now, so no pattern here scans the same run twice.
    .replace(/ ([,.;:])/g, "$1")
    .trim();
  if (text.length <= MAX_LENGTH) return text;
  const cut = text.slice(0, MAX_LENGTH);
  // The last sentence that ends inside the cut: a full stop, then a capital ("Smash Bros. Ultimate" isn't one).
  const ends = [...cut.matchAll(/([\w)"”]+)[.!?] (?=[A-Z0-9"“])/g)]
    .filter((m) => !ABBREVIATION.test(m[1] as string))
    .map((m) => m.index + m[0].length - 1);
  const end = ends.at(-1);
  return end && end > 80 ? text.slice(0, end) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

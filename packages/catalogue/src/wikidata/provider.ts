import { slugify, studioSlug } from "../slug.ts";
import { cleanCompany, GENRE_NAMES } from "../steam/mapping.ts";
import { tagRef } from "../tags.ts";
import type { CatalogueGame, GameProvider, InSeries, NamedRef, TagRef } from "../types.ts";
import {
  ADULT_GENRES,
  EXTRA_GENRE_NAMES,
  primaryGenreOf,
  WIKIDATA_GENRES,
  WIKIDATA_PLATFORMS,
} from "./mapping.ts";

/**
 * QLever, the University of Freiburg's fast mirror of Wikidata, answers the
 * whole-catalogue query in seconds. Wikidata's own endpoint stops queries at
 * 60 s, which this one exceeds, so it is only an option for filtered runs.
 */
export const DEFAULT_WIKIDATA_ENDPOINT = "https://qlever.dev/api/wikidata";

export const USER_AGENT = "memcard/0.1 (game diary; https://github.com/Javgilavi/memcard)";

const PREFIXES = `PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX wikibase: <http://wikiba.se/ontology#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>`;

/** What a game can have several of, or not at all. */
const FACTS = {
  released: ["P577", "MIN(?v)"],
  steamId: ["P1733", "SAMPLE(?v)"],
  platforms: ["P400", 'GROUP_CONCAT(DISTINCT STR(?v); separator="|")'],
  genres: ["P136", 'GROUP_CONCAT(DISTINCT STR(?v); separator="|")'],
  developers: ["P178", 'GROUP_CONCAT(DISTINCT STR(?v); separator="|")'],
  publishers: ["P123", 'GROUP_CONCAT(DISTINCT STR(?v); separator="|")'],
} as const;
export type Fact = keyof typeof FACTS;
/** Among this many games, some have each of those. */
const MANY = 1000;

/** Every video game (instance of Q7889), or those that enough Wikipedias cover. */
const videoGames = (minSitelinks: number) =>
  `?g wdt:P31 wd:Q7889 .${
    minSitelinks > 0
      ? ` ?g wikibase:sitelinks ?wide . FILTER(?wide >= ${Math.floor(minSitelinks)})`
      : ""
  }`;

/** Their names, and how many Wikipedias cover each one (our notability signal). */
export const gamesQuery = (minSitelinks = 0) => `${PREFIXES}
SELECT ?g (SAMPLE(?name) AS ?title) (MAX(?links) AS ?sitelinks) WHERE {
  ${videoGames(minSitelinks)}
  ?g wikibase:sitelinks ?links .
  OPTIONAL { ?g rdfs:label ?en . FILTER(LANG(?en) = "en") }
  OPTIONAL { ?g rdfs:label ?mul . FILTER(LANG(?mul) = "mul") }
  BIND(COALESCE(?en, ?mul) AS ?name)
  FILTER(BOUND(?name))
}
GROUP BY ?g`;

/**
 * One thing about all of them. Asked for one by one: together, a game with ten platforms, five
 * genres and three publishers is 150 rows to group, and the answer took longer than QLever allows.
 */
export const factQuery = (fact: Fact, minSitelinks = 0) => `${PREFIXES}
SELECT ?g (${FACTS[fact][1]} AS ?${fact}) WHERE {
  ${videoGames(minSitelinks)}
  ?g wdt:${FACTS[fact][0]} ?v .
}
GROUP BY ?g`;

/** The names of every ?c that `which` finds. */
const namesQuery = (which: string) => `${PREFIXES}
SELECT ?c (SAMPLE(?name) AS ?label) WHERE {
  ${which}
  OPTIONAL { ?c rdfs:label ?en . FILTER(LANG(?en) = "en") }
  OPTIONAL { ?c rdfs:label ?mul . FILTER(LANG(?mul) = "mul") }
  BIND(COALESCE(?en, ?mul) AS ?name)
  FILTER(BOUND(?name))
}
GROUP BY ?c`;

/** Names of every developer and publisher credited on a video game. */
export const companiesQuery = () =>
  namesQuery("{ ?g wdt:P31 wd:Q7889 ; wdt:P178 ?c } UNION { ?g wdt:P31 wd:Q7889 ; wdt:P123 ?c }");

/**
 * The series each video game is part of, and the wider ones those belong to: Super Mario Odyssey is
 * in Super Mario, and so in Mario.
 */
const IN_SERIES = `{ ?g wdt:P31 wd:Q7889 ; wdt:P179 ?c }
  UNION { ?g wdt:P31 wd:Q7889 ; wdt:P179 ?part . ?part wdt:P179 ?c }`;
export const seriesQuery = () => `${PREFIXES}
SELECT DISTINCT ?g ?c WHERE {
  ${IN_SERIES}
}`;
export const seriesNamesQuery = () => namesQuery(IN_SERIES);

type Binding = Record<string, { value: string } | undefined>;

/** Times a question is asked before giving up, and how long to wait in between unless told. */
const TRIES = 5;
const WAIT_MS = 60_000;
const sleepFor = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export interface AskOptions {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Asks, and asks again after a while if the server is busy, wants fewer questions a minute (429) or
 * stops half-way through its answer, which it can only say by ending it with an error.
 */
export async function runSparql(
  endpoint: string,
  query: string,
  { fetch: fetchFn = fetch, sleep = sleepFor }: AskOptions = {},
): Promise<Binding[]> {
  for (let left = TRIES - 1; ; left--) {
    const answer = await askOnce(endpoint, query, fetchFn).catch((error: Error) => ({
      failed: `no answer: ${error.message}`,
      wait: WAIT_MS,
    }));
    if (Array.isArray(answer)) return answer;
    if (left === 0 || answer.wait === null)
      throw new Error(`Wikidata query failed (${answer.failed})`);
    await sleep(answer.wait);
  }
}

/** The rows; or what went wrong, and how long to wait before asking again (null: no use). */
async function askOnce(
  endpoint: string,
  query: string,
  fetchFn: typeof fetch,
): Promise<Binding[] | { failed: string; wait: number | null }> {
  const response = await fetchFn(endpoint, {
    method: "POST",
    headers: {
      Accept: "application/sparql-results+json",
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": USER_AGENT,
    },
    body: new URLSearchParams({ query }),
    redirect: "follow",
  });
  const text = await response.text();
  if (!response.ok) {
    const seconds = Number(response.headers.get("retry-after"));
    const busy = response.status === 429 || response.status >= 500;
    return {
      failed: `${response.status}: ${text.slice(0, 400)}`,
      wait: busy ? (seconds > 0 && seconds <= 600 ? seconds * 1000 : WAIT_MS) : null,
    };
  }
  try {
    return (JSON.parse(text) as { results: { bindings: Binding[] } }).results.bindings;
  } catch {
    // Tens of megabytes: only its end, where the reason is.
    return { failed: `the answer stopped half-way: …${text.slice(-400)}`, wait: WAIT_MS };
  }
}

/**
 * Many adult-only games in Wikidata carry no adult genre, only a telling
 * title. Whole words only, so "Sexy Brutale" or "Essex" stay (and no "xxx":
 * xXx is a 2002 Game Boy Advance game).
 */
const ADULT_TITLE = /\b(hentai|porn|porno|nsfw|erotic|eroge|sex|nude|nudity)\b/i;

const qid = (uri: string) => uri.slice(uri.lastIndexOf("/") + 1);
/** What `namesQuery` found, by Wikidata's id. */
const namesOf = (rows: Binding[]) =>
  new Map(
    rows.flatMap(({ c, label }) =>
      c?.value && label?.value ? [[qid(c.value), label.value] as const] : [],
    ),
  );
const list = (value: string | undefined) =>
  value ? value.split("|").filter(Boolean).map(qid) : [];

/** How notable a game is, from the number of Wikipedias with an article on it (0–60). */
export function popularityFromSitelinks(sitelinks: number) {
  return Math.min(60, Math.round(30 * Math.log10(1 + Math.max(0, sitelinks))));
}

export interface WikidataOptions {
  /** SPARQL endpoint. Default: QLever's Wikidata mirror. */
  endpoint?: string;
  /** Only games with at least this many Wikipedia articles (0 = every game). */
  minSitelinks?: number;
  /** Games per stored page. */
  pageSize?: number;
  fetch?: typeof fetch;
  /** Between a question and asking it again. */
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Every video game in Wikidata, the free (CC0) knowledge base behind
 * Wikipedia: about 175,000 games from the 1950s to announced releases, kept
 * current by its community. No API key. It has no cover art or summaries;
 * those come from Steam (by the Steam id Wikidata records) and IGDB.
 */
export class WikidataProvider implements GameProvider {
  readonly name = "wikidata";
  /** Items skipped as adult-only during the last fetch, for pruning stored copies. */
  readonly unsuitable = { externalIds: [] as string[], steamAppIds: [] as number[] };
  /** Genres we have no word for, and how many games have nothing else, as the last fetch found them. */
  private readonly unknown = new Map<string, number>();

  constructor(private readonly options: WikidataOptions = {}) {}

  toCatalogueGame(row: Binding, companies: Map<string, string>): CatalogueGame | null {
    const id = row.g?.value ? qid(row.g.value) : null;
    const title = row.title?.value?.trim();
    if (!id || !title || /^Q\d+$/.test(title)) return null;
    const genreIds = list(row.genres?.value);
    if (genreIds.some((g) => ADULT_GENRES.has(g)) || ADULT_TITLE.test(title)) {
      this.unsuitable.externalIds.push(id);
      return null;
    }

    const genres = [
      ...new Set(
        genreIds.flatMap((g) => (WIKIDATA_GENRES[g]?.genre ? [WIKIDATA_GENRES[g].genre] : [])),
      ),
    ];
    if (genres.length === 0)
      for (const g of genreIds)
        if (!WIKIDATA_GENRES[g]) this.unknown.set(g, (this.unknown.get(g) ?? 0) + 1);
    const tags = [...new Set(genreIds.flatMap((g) => WIKIDATA_GENRES[g]?.tags ?? []))].flatMap(
      (slug): TagRef[] => {
        const t = tagRef(slug);
        return t ? [t] : [];
      },
    );
    const platforms = [
      ...new Map(
        list(row.platforms?.value).flatMap((p) => {
          const ref = WIKIDATA_PLATFORMS[p];
          return ref ? [[ref.slug, ref] as const] : [];
        }),
      ).values(),
    ];
    const company = (ids: string[]): NamedRef[] => [
      ...new Map(
        ids.flatMap((c) => {
          const label = companies.get(c);
          if (!label) return [];
          const name = cleanCompany(label);
          const slug = studioSlug(name);
          return slug ? [[slug, { slug, name }] as const] : [];
        }),
      ).values(),
    ];

    const released = row.released?.value?.slice(0, 10) ?? null;
    const steamId = row.steamId?.value;
    return {
      externalId: id,
      // From the title, like other sources (Wikidata's IGDB id can name one edition).
      slug: slugify(title) || id.toLowerCase(),
      title,
      summary: "",
      coverUrl: null,
      firstReleasedOn:
        released && /^\d{4}-\d{2}-\d{2}$/.test(released) && released >= "1950" ? released : null,
      kind: "main",
      parentExternalId: null,
      popularity: popularityFromSitelinks(Number(row.sitelinks?.value ?? 0)),
      platforms,
      genres: genres.map((slug) => ({
        slug,
        name: GENRE_NAMES[slug] ?? EXTRA_GENRE_NAMES[slug] ?? slug,
      })),
      primaryGenre: primaryGenreOf(genres),
      tags,
      developers: company(list(row.developers?.value)),
      publishers: company(list(row.publishers?.value)),
      links:
        steamId && /^\d+$/.test(steamId)
          ? [{ kind: "steam", url: `https://store.steampowered.com/app/${steamId}/` }]
          : [],
    };
  }

  private ask(query: string) {
    const { endpoint = DEFAULT_WIKIDATA_ENDPOINT, fetch, sleep } = this.options;
    return runSparql(endpoint, query, { fetch, sleep });
  }

  async fetchSeries(): Promise<InSeries[]> {
    const rows = await this.ask(seriesQuery());
    const names = namesOf(await this.ask(seriesNamesQuery()));
    return rows.flatMap(({ g, c }) => {
      const name = c && names.get(qid(c.value))?.trim();
      const slug = name && slugify(name);
      // Without a name in English there's nothing to call it but its number.
      if (!g || !slug || /^Q\d+$/.test(name)) return [];
      return [{ externalId: qid(g.value), series: { slug, name } }];
    });
  }

  /**
   * After `fetchGames`: the genres that would help most if `WIKIDATA_GENRES` had them, by how many
   * games are left without any.
   */
  async unknownGenres(limit = 60): Promise<{ id: string; name: string; games: number }[]> {
    const top = [...this.unknown].sort((a, b) => b[1] - a[1]).slice(0, limit);
    if (top.length === 0) return [];
    const wanted = top.map(([id]) => `wd:${id}`).join(" ");
    const names = namesOf(await this.ask(namesQuery(`VALUES ?c { ${wanted} }`)));
    return top.map(([id, games]) => ({ id, name: names.get(id) ?? "(no English name)", games }));
  }

  async *fetchGames(): AsyncIterable<CatalogueGame[]> {
    this.unknown.clear();
    const { minSitelinks } = this.options;
    // One question after another: the server counts the time that each of us takes.
    const rows = await this.ask(gamesQuery(minSitelinks));
    const byGame = new Map(rows.map((row) => [row.g?.value, row]));
    for (const fact of Object.keys(FACTS) as Fact[]) {
      const known = await this.ask(factQuery(fact, minSitelinks));
      // Something is wrong there. Storing it would take the genres, say, away from every game.
      if (known.length === 0 && rows.length >= MANY)
        throw new Error(`Wikidata says that no game has any ${fact}: nothing was stored`);
      for (const found of known) {
        const row = byGame.get(found.g?.value);
        if (row) row[fact] = found[fact];
      }
    }
    const companies = namesOf(await this.ask(companiesQuery()));
    // Most notable first, so a partial run still has the games people look for.
    const all = rows
      .map((row) => this.toCatalogueGame(row, companies))
      .filter((g): g is CatalogueGame => g !== null)
      .sort((a, b) => b.popularity - a.popularity || a.title.localeCompare(b.title));
    const size = this.options.pageSize ?? 500;
    for (let i = 0; i < all.length; i += size) yield all.slice(i, i + size);
  }
}

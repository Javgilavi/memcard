import { type SteamItem, SteamStoreClient } from "../src/index.ts";

/** A Steam store item as the batch API returns it. */
export function item(appid: number, overrides: Partial<SteamItem> = {}): SteamItem {
  return {
    appid,
    item_type: 0,
    success: 1,
    visible: true,
    name: `Game™ ${appid}`,
    tags: [
      { tagid: 1, weight: 900 },
      { tagid: 2, weight: 800 },
      { tagid: 3, weight: 700 },
    ],
    categories: { supported_player_categoryids: [2] },
    reviews: { summary_filtered: { review_count: 50_000, percent_positive: 92 } },
    basic_info: {
      short_description: "Rock &amp; roll.",
      developers: [{ name: "Studio, Inc." }],
      publishers: [{ name: "Publisher LLC" }],
    },
    release: { steam_release_date: 1_600_000_000 },
    assets: {
      asset_url_format: `steam/apps/${appid}/\${FILENAME}`,
      library_capsule: "abc/library_capsule.jpg",
      library_capsule_2x: "abc/library_capsule_2x.jpg",
    },
    platforms: { windows: true, mac: true },
    game_rating: { rating: "m", descriptors: ["Blood and Gore", "Violence"], agency: 1 },
    ...overrides,
  };
}

export function fakeSteam(items: SteamItem[], charts: number[]) {
  const fetchFn = (async (input: string | URL) => {
    const url = String(input);
    const json = (body: unknown) => Response.json(body);
    if (url.includes("GetMostPlayedGames"))
      return json({ response: { ranks: charts.map((appid) => ({ appid })) } });
    if (url.includes("featuredcategories"))
      return json({ top_sellers: { items: [] }, new_releases: { items: [] } });
    if (url.includes("steamspy")) return json({});
    if (url.includes("populartags")) {
      return json([
        { tagid: 1, name: "Souls-like" },
        { tagid: 2, name: "Open World" },
        { tagid: 3, name: "Third Person" },
      ]);
    }
    if (url.includes("GetItems")) {
      const input = JSON.parse(decodeURIComponent(url.split("input_json=")[1] ?? "{}"));
      const ids = new Set(input.ids.map((i: { appid: number }) => i.appid));
      const pegi = input.context.country_code === "GB";
      return json({
        response: {
          store_items: items
            .filter((it) => ids.has(it.appid))
            .map((it) =>
              pegi
                ? { ...it, game_rating: { rating: "16", descriptors: ["Violence"], agency: 2 } }
                : it,
            ),
        },
      });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  return new SteamStoreClient({ fetch: fetchFn, sleep: async () => {}, intervalMs: 0 });
}

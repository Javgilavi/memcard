/**
 * Where a game can be bought or played. Exact links come from the catalogue
 * (e.g. a verified Steam page); where we have none, we add a search on the
 * store that matches the game's platforms, clearly marked as a search.
 * Pure: safe to import from client code via `@memcard/core/stores`.
 */
import type { gameLinks } from "@memcard/db/schema";

/** The stores we know, as defined by the database enum. */
export type StoreId = (typeof gameLinks.$inferSelect)["kind"];

export interface StoreLinkView {
  store: StoreId;
  label: string;
  url: string;
  /** False when the link is a store search rather than the game's own page. */
  exact: boolean;
}

const LABELS: Record<StoreId, string> = {
  steam: "Steam",
  epic: "Epic Games Store",
  gog: "GOG",
  playstation: "PlayStation Store",
  xbox: "Xbox Store",
  nintendo: "Nintendo eShop",
  itch: "itch.io",
  official: "Official site",
};

/** Platform slugs (IGDB style) that each store sells for. */
const STORE_PLATFORMS: Partial<Record<StoreId, string[]>> = {
  epic: ["win"],
  playstation: ["ps4--1", "ps5"],
  xbox: ["xboxone", "series-x-s"],
  nintendo: ["switch", "switch-2"],
};

const SEARCH_URLS: Partial<Record<StoreId, (q: string) => string>> = {
  epic: (q) => `https://store.epicgames.com/en-US/browse?q=${q}&sortBy=relevancy&sortDir=DESC`,
  playstation: (q) => `https://store.playstation.com/en-us/search/${q}`,
  xbox: (q) => `https://www.xbox.com/en-US/search/results/games?q=${q}`,
  nintendo: (q) => `https://www.nintendo.com/us/search/#q=${q}&p=1&cat=gme&sort=df`,
};

/** Display order: PC stores first, then consoles. */
const ORDER: StoreId[] = [
  "steam",
  "epic",
  "gog",
  "itch",
  "playstation",
  "xbox",
  "nintendo",
  "official",
];

export function storeLinksFor(game: {
  title: string;
  platforms: { slug: string }[];
  links: { kind: StoreId; url: string }[];
}): StoreLinkView[] {
  const views = new Map<StoreId, StoreLinkView>();
  for (const link of game.links) {
    views.set(link.kind, {
      store: link.kind,
      label: LABELS[link.kind],
      url: link.url,
      exact: true,
    });
  }
  const platformSlugs = new Set(game.platforms.map((p) => p.slug));
  const query = encodeURIComponent(game.title);
  for (const [store, slugs] of Object.entries(STORE_PLATFORMS) as [StoreId, string[]][]) {
    const search = SEARCH_URLS[store];
    if (!views.has(store) && search && slugs.some((s) => platformSlugs.has(s))) {
      views.set(store, { store, label: LABELS[store], url: search(query), exact: false });
    }
  }
  return ORDER.flatMap((store) => {
    const view = views.get(store);
    return view ? [view] : [];
  });
}

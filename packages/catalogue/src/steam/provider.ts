import { tagRef } from "../tags.ts";
import type { CatalogueGame, GameProvider, NamedRef, TagRef } from "../types.ts";
import { type SteamItem, SteamStoreClient, steamAssetUrl } from "./client.ts";
import {
  cleanCompany,
  cleanTitle,
  contentLabels,
  decodeEntities,
  esrbLabel,
  GENRE_NAMES,
  genresFromTags,
  pegiLabel,
  playerLabels,
  STEAM_TAG_LABELS,
} from "./mapping.ts";

export interface SteamDiscoveryOptions {
  /** Pages of SteamSpy's full catalogue to scan (1,000 games each, most owned first). */
  steamSpyPages?: number;
  /** Skip games with fewer Steam reviews than this (Steam-wide charts are exempt). Default 200. */
  minReviews?: number;
  /** Skip games rated below this share of positive reviews. */
  minPositive?: number;
  /** Explicit app ids to import, e.g. from a user's library (no quality filter). */
  appIds?: number[];
  client?: SteamStoreClient;
}

/**
 * Steam content descriptors: 1 some nudity/sexual content, 2 violence/gore,
 * 3 adult-only sexual content, 4 frequent nudity/sexual content, 5 general
 * mature. Mainstream mature games (Cyberpunk 2077, Baldur's Gate 3, Witcher 3)
 * carry 1, 2 and 5 — only 3 marks an adult-only game by itself.
 */
const ADULT_ONLY_DESCRIPTOR = 3;
const FREQUENT_SEXUAL_DESCRIPTOR = 4;
const ADULT_TAGS = new Set(["Sexual Content", "Nudity", "NSFW", "Hentai"]);
/** Tags that mark an adult-only game wherever they rank. */
const EXPLICIT_TAGS = new Set(["NSFW", "Hentai"]);

/**
 * Adult-only, not merely mature: the adult-only descriptor; or frequent
 * sexual content that is also what players tag it for first; or explicit
 * tags near the top. Nudity/Sexual Content tags lower down (Rust, Cyberpunk
 * 2077) don't count.
 */
function isAdultOnly(item: SteamItem, tagNames: string[] = []) {
  const descriptors = item.content_descriptorids ?? [];
  if (descriptors.includes(ADULT_ONLY_DESCRIPTOR)) return true;
  if (
    descriptors.includes(FREQUENT_SEXUAL_DESCRIPTOR) &&
    tagNames.slice(0, 2).some((name) => ADULT_TAGS.has(name))
  )
    return true;
  return tagNames.slice(0, 5).some((name) => EXPLICIT_TAGS.has(name));
}

/** Top player tags that mark tools rather than games (Wallpaper Engine, OBS, SteamVR…). */
const SOFTWARE_TAGS = new Set(["Software", "Utilities"]);

/**
 * Whether a store item is something memcard shouldn't list at all: software
 * and tools (store type 6, or "Software"/"Utilities" among its top tags) or
 * adult-only content. Unlike art or popularity, this doesn't change over time,
 * so copies already in the catalogue are removed too (see pruneGames).
 */
export function isUnsuitableSteamItem(item: SteamItem, tagNames?: string[]) {
  if (item.type === 6) return true;
  if (tagNames?.slice(0, 3).some((name) => SOFTWARE_TAGS.has(name))) return true;
  return isAdultOnly(item, tagNames);
}

/** A visible game (not DLC, video, software or adult-only) with cover art. */
export function isSuitableSteamItem(item: SteamItem, tagNames?: string[]) {
  if (item.item_type !== 0 || item.visible === false) return false;
  if (isUnsuitableSteamItem(item, tagNames)) return false;
  return Boolean(item.assets?.library_capsule || item.assets?.library_capsule_2x);
}

function slugify(text: string) {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const ref = (name: string): NamedRef => ({ slug: slugify(name), name });

/** An item's user tags as names, most voted first. */
export function tagNamesOf(item: SteamItem, tagNames: Map<number, string>): string[] {
  return (item.tags ?? [])
    .slice()
    .sort((a, b) => b.weight - a.weight)
    .flatMap((t) => (tagNames.get(t.tagid) ? [tagNames.get(t.tagid) as string] : []));
}

/**
 * Discovers games on Steam and describes them in the catalogue's shape, with
 * no API key: Steam's charts and store front, plus SteamSpy's catalogue sorted
 * by owners, filtered for quality; details come from Steam's batch store API.
 * The worker runs this daily, so new and newly popular games appear on their own.
 */
export class SteamProvider implements GameProvider {
  readonly name = "steam";
  private readonly client: SteamStoreClient;
  /** Apps seen during the last fetch that memcard shouldn't list (software, adult). */
  readonly unsuitable = { externalIds: [] as string[], steamAppIds: [] as number[] };

  constructor(private readonly options: SteamDiscoveryOptions = {}) {
    this.client = options.client ?? new SteamStoreClient();
  }

  /**
   * App ids to look at. Steam-wide charts (most played, SteamSpy top 100s) are
   * "charted" and skip the review minimum; the store front page's lists are
   * not, because new releases there include many titles with no track record.
   */
  async discover(): Promise<{ appids: number[]; charted: Set<number> }> {
    if (this.options.appIds)
      return { appids: this.options.appIds, charted: new Set(this.options.appIds) };
    const charted = new Set<number>();
    const all = new Set<number>();
    const [mostPlayed, featured, top, recent] = await Promise.allSettled([
      this.client.mostPlayed(),
      this.client.featured(),
      this.client.steamSpy("top100forever"),
      this.client.steamSpy("top100in2weeks"),
    ]);
    for (const source of [mostPlayed, top, recent]) {
      if (source.status === "fulfilled") for (const id of source.value) charted.add(id);
    }
    if (featured.status === "fulfilled") for (const id of featured.value) all.add(id);
    for (const id of charted) all.add(id);
    for (let page = 0; page < (this.options.steamSpyPages ?? 1); page++) {
      try {
        for (const id of await this.client.steamSpy({ page })) all.add(id);
      } catch {
        break; // SteamSpy is a bonus source; the charts are enough to carry on.
      }
    }
    return { appids: [...all], charted };
  }

  /** Whether a store item is a real, reasonably popular, non-adult game with art. */
  accepts(item: SteamItem, charted: boolean, tagNames?: string[]): boolean {
    if (item.release?.is_coming_soon) return false;
    if (!isSuitableSteamItem(item, tagNames)) return false;
    const reviews = item.reviews?.summary_filtered;
    if (charted) return true;
    return (
      (reviews?.review_count ?? 0) >= (this.options.minReviews ?? 200) &&
      (reviews?.percent_positive ?? 0) >= (this.options.minPositive ?? 70)
    );
  }

  toCatalogueGame(item: SteamItem, tagNames: Map<number, string>, pegi?: SteamItem): CatalogueGame {
    const names = tagNamesOf(item, tagNames);
    const genres = genresFromTags(names);
    const labels = [
      ...names.flatMap((n) => (STEAM_TAG_LABELS[n] ? [STEAM_TAG_LABELS[n]] : [])),
      ...playerLabels(item.categories?.supported_player_categoryids ?? []),
      ...contentLabels([
        ...(item.game_rating?.descriptors ?? []),
        ...(pegi?.game_rating?.descriptors ?? []),
      ]),
      item.game_rating?.agency === 1 ? esrbLabel(item.game_rating.rating) : null,
      pegi?.game_rating?.agency === 2 ? pegiLabel(pegi.game_rating.rating) : null,
    ];
    const tags = [...new Set(labels.filter((l): l is string => Boolean(l)))].flatMap((slug) => {
      const t = tagRef(slug);
      return t ? [t] : ([] as TagRef[]);
    });
    const released = item.release?.original_release_date ?? item.release?.steam_release_date;
    const reviews = item.reviews?.summary_filtered?.review_count ?? 0;
    const title = cleanTitle(item.name);
    return {
      externalId: String(item.appid),
      slug: slugify(title) || `steam-${item.appid}`,
      title,
      summary: decodeEntities(item.basic_info?.short_description ?? ""),
      // The 600×900 capsule is larger than any card; the 2x file is sometimes listed but missing.
      coverUrl: steamAssetUrl(
        item,
        item.assets?.library_capsule ?? item.assets?.library_capsule_2x,
      ),
      firstReleasedOn: released ? new Date(released * 1000).toISOString().slice(0, 10) : null,
      kind: "main",
      parentExternalId: null,
      popularity: reviews > 0 ? Math.min(100, Math.round(20 * Math.log10(reviews) * 10) / 10) : 0,
      platforms: [
        { slug: "win", name: "PC (Microsoft Windows)", abbreviation: "PC" },
        ...(item.platforms?.mac ? [{ slug: "mac", name: "Mac", abbreviation: "Mac" }] : []),
      ],
      genres: genres.map((slug) => ({ slug, name: GENRE_NAMES[slug] ?? slug })),
      primaryGenre: genres[0] ?? null,
      tags,
      developers: [
        ...new Set((item.basic_info?.developers ?? []).map((d) => cleanCompany(d.name))),
      ].map(ref),
      publishers: [
        ...new Set((item.basic_info?.publishers ?? []).map((p) => cleanCompany(p.name))),
      ].map(ref),
      links: [{ kind: "steam", url: `https://store.steampowered.com/app/${item.appid}/` }],
    };
  }

  async *fetchGames(): AsyncIterable<CatalogueGame[]> {
    const { appids, charted } = await this.discover();
    const tagNames = await this.client.getTagNames();
    for (let i = 0; i < appids.length; i += 100) {
      const batch = appids.slice(i, i + 100);
      const [us, gb] = await Promise.all([
        this.client.getItems(batch, "US"),
        this.client.getItems(batch, "GB"),
      ]);
      const pegiById = new Map(gb.map((it) => [it.appid, it]));
      for (const it of us) {
        if (isUnsuitableSteamItem(it, tagNamesOf(it, tagNames))) {
          this.unsuitable.externalIds.push(String(it.appid));
          this.unsuitable.steamAppIds.push(it.appid);
        }
      }
      const page = us
        .filter((it) => this.accepts(it, charted.has(it.appid), tagNamesOf(it, tagNames)))
        .map((it) => this.toCatalogueGame(it, tagNames, pegiById.get(it.appid)));
      if (page.length > 0) yield page;
    }
  }
}

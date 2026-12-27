import { z } from "zod";
import data from "../seed/games.json" with { type: "json" };
import { OWN_LABELS } from "./own-labels.ts";
import { slugify, studioSlug } from "./slug.ts";
import { tagRef } from "./tags.ts";
import type {
  CatalogueGame,
  GameProvider,
  InSeries,
  NamedRef,
  StoreKind,
  TagRef,
} from "./types.ts";

/**
 * A hand-curated catalogue so the app works locally and in CI without IGDB
 * credentials. The data lives in `seed/games.json`; covers live in
 * `apps/web/public/covers/<slug>.webp`, and the labels we draw ourselves for games without
 * official art in `label-<slug>.webp`. See `seed/README.md` to add a game.
 */

const seedGameSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  title: z.string().min(1),
  released: z.iso.date().nullable(),
  kind: z.enum(["main", "dlc", "expansion", "remake", "remaster", "port", "bundle", "other"]),
  parent: z.string().nullable(),
  popularity: z.number().min(0).max(100),
  platforms: z.array(z.string()).min(1),
  genres: z.array(z.string()).min(1),
  developers: z.array(z.string()),
  publishers: z.array(z.string()),
  summary: z.string(),
  links: z.object({ steam: z.url().optional(), epic: z.url().optional() }),
  /** Label slugs from src/tags.ts, e.g. "first-person", "esrb-m", "goty". */
  tags: z.array(z.string()).default([]),
  /** The series it's in, called as Wikidata calls it. */
  series: z.string().optional(),
  /**
   * "label" when we have no official art of it and drew our own (`apps/web/scripts/labels`).
   * False when there's no file at all yet: the card shows the title instead.
   */
  cover: z.union([z.boolean(), z.literal("label")]).default(true),
});

const seedFileSchema = z
  .object({
    platforms: z.record(
      z.string(),
      z.object({ slug: z.string(), name: z.string(), abbreviation: z.string() }),
    ),
    genres: z.record(z.string(), z.object({ slug: z.string(), name: z.string() })),
    games: z.array(seedGameSchema),
  })
  .superRefine((file, ctx) => {
    const slugs = new Set(file.games.map((g) => g.slug));
    const issue = (i: number, message: string) =>
      ctx.addIssue({ code: "custom", message, path: ["games", i] });
    if (slugs.size !== file.games.length) issue(0, "duplicate slugs in games");
    file.games.forEach((game, i) => {
      for (const p of game.platforms) {
        if (!file.platforms[p]) issue(i, `${game.slug}: unknown platform "${p}"`);
      }
      for (const g of game.genres) {
        if (!file.genres[g]) issue(i, `${game.slug}: unknown genre "${g}"`);
      }
      for (const t of game.tags) {
        if (!tagRef(t)) issue(i, `${game.slug}: unknown label "${t}" (add it to src/tags.ts)`);
      }
      if (game.parent && !slugs.has(game.parent)) {
        issue(i, `${game.slug}: unknown parent "${game.parent}"`);
      }
    });
  });

const coverOf = ({ slug, cover }: { slug: string; cover: boolean | "label" }) =>
  cover ? `${cover === "label" ? OWN_LABELS : "/covers/"}${slug}.webp` : null;

const companyRef = (name: string): NamedRef => ({ slug: studioSlug(name), name });

/** Looks up a key the schema has already checked exists. */
function lookup<T>(table: Record<string, T>, key: string): T {
  const value = table[key];
  if (value === undefined) throw new Error(`seed: missing key ${key}`);
  return value;
}

const file = seedFileSchema.parse(data);

function loadSeed(): CatalogueGame[] {
  return file.games.map((g) => ({
    externalId: g.slug,
    slug: g.slug,
    title: g.title,
    summary: g.summary,
    coverUrl: coverOf(g),
    firstReleasedOn: g.released,
    kind: g.kind,
    parentExternalId: g.parent,
    popularity: g.popularity,
    platforms: g.platforms.map((key) => lookup(file.platforms, key)),
    genres: g.genres.map((key) => lookup(file.genres, key)),
    // The first genre listed is the one that describes the game best.
    primaryGenre: g.genres[0] ? lookup(file.genres, g.genres[0]).slug : null,
    tags: g.tags.map((slug) => tagRef(slug) as TagRef),
    developers: g.developers.map(companyRef),
    publishers: g.publishers.map(companyRef),
    links: Object.entries(g.links).flatMap(([kind, url]) =>
      url ? [{ kind: kind as StoreKind, url }] : [],
    ),
  }));
}

export const SEED_GAMES: CatalogueGame[] = loadSeed();

export class SeedProvider implements GameProvider {
  readonly name = "seed";
  async *fetchGames(): AsyncIterable<CatalogueGame[]> {
    // Pages of 100 keep each import transaction small.
    for (let i = 0; i < SEED_GAMES.length; i += 100) yield SEED_GAMES.slice(i, i + 100);
  }
  async fetchSeries(): Promise<InSeries[]> {
    return file.games.flatMap(({ slug, series }) =>
      series ? [{ externalId: slug, series: { slug: slugify(series), name: series } }] : [],
    );
  }
}

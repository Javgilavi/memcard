import type { Db, DbOrTx } from "@memcard/db";
import {
  companies,
  gameCompanies,
  gameExternalIds,
  gameGenres,
  gameLinks,
  gamePlatforms,
  games,
  gameTags,
  genres,
  platforms,
  tags,
} from "@memcard/db/schema";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { CatalogueGame, GameProvider, NamedRef, TagRef } from "./types.ts";

/** Upserts reference rows by slug and returns slug → id. */
async function upsertRefs(
  tx: DbOrTx,
  table: typeof platforms | typeof genres | typeof companies,
  refs: (NamedRef & { abbreviation?: string | null })[],
) {
  const unique = [...new Map(refs.map((r) => [r.slug, r])).values()];
  if (unique.length === 0) return new Map<string, string>();
  const rows = await tx
    .insert(table)
    .values(unique)
    .onConflictDoUpdate({ target: table.slug, set: { name: sql`excluded.name` } })
    .returning({ id: table.id, slug: table.slug });
  return new Map(rows.map((r) => [r.slug, r.id]));
}

/**
 * Which source wins when several describe the same game: the hand-curated
 * seed, then IGDB, then Steam auto-discovery. Unknown providers rank last.
 */
const TRUST = ["seed", "igdb", "steam"];
function trustRank(provider: string) {
  const i = TRUST.indexOf(provider);
  return i === -1 ? TRUST.length : i;
}

/** Upserts labels by slug (keeping name and category current) and returns slug → id. */
async function upsertTags(tx: DbOrTx, refs: TagRef[]) {
  const unique = [...new Map(refs.map((r) => [r.slug, r])).values()];
  if (unique.length === 0) return new Map<string, string>();
  const rows = await tx
    .insert(tags)
    .values(unique)
    .onConflictDoUpdate({
      target: tags.slug,
      set: { name: sql`excluded.name`, category: sql`excluded.category` },
    })
    .returning({ id: tags.id, slug: tags.slug });
  return new Map(rows.map((r) => [r.slug, r.id]));
}

async function freeSlug(tx: DbOrTx, slug: string, gameId?: string) {
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? slug : `${slug}-${n}`;
    const [taken] = await tx.select({ id: games.id }).from(games).where(eq(games.slug, candidate));
    if (!taken || taken.id === gameId) return candidate;
  }
}

/**
 * Stores one page of provider games under our own ids. Idempotent: running the
 * same page twice changes nothing. Returns how many games were new.
 */
export async function storeGames(db: Db, provider: string, page: CatalogueGame[]) {
  if (page.length === 0) return 0;
  return db.transaction(async (tx) => {
    const platformIds = await upsertRefs(
      tx,
      platforms,
      page.flatMap((g) => g.platforms),
    );
    const genreIds = await upsertRefs(
      tx,
      genres,
      page.flatMap((g) => g.genres),
    );
    const tagIds = await upsertTags(
      tx,
      page.flatMap((g) => g.tags),
    );
    const companyIds = await upsertRefs(
      tx,
      companies,
      page.flatMap((g) => [...g.developers, ...g.publishers]),
    );

    const existing = await tx
      .select({ externalId: gameExternalIds.externalId, gameId: gameExternalIds.gameId })
      .from(gameExternalIds)
      .where(
        and(
          eq(gameExternalIds.provider, provider),
          inArray(
            gameExternalIds.externalId,
            page.map((g) => g.externalId),
          ),
        ),
      );
    const known = new Map(existing.map((e) => [e.externalId, e.gameId]));

    // Games this provider hasn't seen may already exist from another source:
    // match them by their exact store page so they aren't duplicated.
    const unseenLinks = page
      .filter((g) => !known.has(g.externalId))
      .flatMap((g) => g.links.map((l) => l.url));
    const byLink = new Map<string, string>();
    if (unseenLinks.length > 0) {
      const rows = await tx
        .select({ url: gameLinks.url, gameId: gameLinks.gameId })
        .from(gameLinks)
        .where(inArray(gameLinks.url, unseenLinks));
      for (const r of rows) byLink.set(r.url, r.gameId);
    }
    const matched = new Map<string, string>();
    for (const g of page) {
      if (known.has(g.externalId)) continue;
      const hit = g.links.map((l) => byLink.get(l.url)).find(Boolean);
      if (hit) matched.set(g.externalId, hit);
    }

    // Second chance: the same title released the same year is the same game
    // (stores list re-releases, like Skyrim and Skyrim Special Edition, separately).
    const unmatched = page.filter((g) => !known.has(g.externalId) && !matched.has(g.externalId));
    if (unmatched.length > 0) {
      const rows = await tx
        .select({ id: games.id, title: games.title, released: games.firstReleasedOn })
        .from(games)
        .where(
          inArray(
            sql`lower(${games.title})`,
            unmatched.map((g) => g.title.toLowerCase()),
          ),
        );
      for (const g of unmatched) {
        const year = g.firstReleasedOn?.slice(0, 4);
        const same = rows.find(
          (r) =>
            r.title.toLowerCase() === g.title.toLowerCase() &&
            year &&
            r.released?.slice(0, 4) === year,
        );
        if (same) matched.set(g.externalId, same.id);
      }
    }

    // A game described by a more trusted source keeps that description.
    const candidateIds = [...known.values(), ...matched.values()];
    const trustedElsewhere = new Set<string>();
    if (candidateIds.length > 0) {
      const owners = await tx
        .select({ gameId: gameExternalIds.gameId, provider: gameExternalIds.provider })
        .from(gameExternalIds)
        .where(inArray(gameExternalIds.gameId, candidateIds));
      for (const o of owners) {
        if (o.provider !== provider && trustRank(o.provider) < trustRank(provider)) {
          trustedElsewhere.add(o.gameId);
        }
      }
    }
    let created = 0;

    for (const g of page) {
      const fields = {
        title: g.title,
        summary: g.summary,
        coverUrl: g.coverUrl,
        firstReleasedOn: g.firstReleasedOn,
        kind: g.kind,
        popularity: g.popularity,
        primaryGenreId: (g.primaryGenre && genreIds.get(g.primaryGenre)) || null,
      };
      let gameId = known.get(g.externalId) ?? matched.get(g.externalId);
      const linkOnly = gameId !== undefined && trustedElsewhere.has(gameId);
      if (gameId && !linkOnly) {
        await tx.update(games).set(fields).where(eq(games.id, gameId));
      } else if (!gameId) {
        const [row] = await tx
          .insert(games)
          .values({ ...fields, slug: await freeSlug(tx, g.slug) })
          .returning({ id: games.id });
        gameId = row?.id;
        if (!gameId) throw new Error("Game insert returned no row");
        created++;
      }
      await tx
        .insert(gameExternalIds)
        .values({
          gameId,
          provider,
          externalId: g.externalId,
          parentExternalId: g.parentExternalId,
        })
        .onConflictDoUpdate({
          target: [gameExternalIds.provider, gameExternalIds.externalId],
          set: { parentExternalId: g.parentExternalId, syncedAt: new Date() },
        });

      // Only record that this provider knows the game; keep the trusted description.
      if (linkOnly) continue;

      await tx.delete(gamePlatforms).where(eq(gamePlatforms.gameId, gameId));
      await tx.delete(gameGenres).where(eq(gameGenres.gameId, gameId));
      await tx.delete(gameCompanies).where(eq(gameCompanies.gameId, gameId));
      await tx.delete(gameLinks).where(eq(gameLinks.gameId, gameId));
      await tx.delete(gameTags).where(eq(gameTags.gameId, gameId));
      const id = gameId;
      const platformRows = g.platforms.flatMap((p) => {
        const platformId = platformIds.get(p.slug);
        return platformId ? [{ gameId: id, platformId }] : [];
      });
      const genreRows = g.genres.flatMap((x) => {
        const genreId = genreIds.get(x.slug);
        return genreId ? [{ gameId: id, genreId }] : [];
      });
      const companyRows = [
        ...g.developers.map((c) => ({ ref: c, role: "developer" as const })),
        ...g.publishers.map((c) => ({ ref: c, role: "publisher" as const })),
      ].flatMap(({ ref, role }) => {
        const companyId = companyIds.get(ref.slug);
        return companyId ? [{ gameId: id, companyId, role }] : [];
      });
      if (platformRows.length)
        await tx.insert(gamePlatforms).values(platformRows).onConflictDoNothing();
      if (genreRows.length) await tx.insert(gameGenres).values(genreRows).onConflictDoNothing();
      if (companyRows.length)
        await tx.insert(gameCompanies).values(companyRows).onConflictDoNothing();
      // One link per store; the first wins if a provider lists several.
      const linkRows = [...new Map(g.links.map((l) => [l.kind, l])).values()].map((l) => ({
        gameId: id,
        kind: l.kind,
        url: l.url,
      }));
      if (linkRows.length) await tx.insert(gameLinks).values(linkRows);
      const tagRows = g.tags.flatMap((t) => {
        const tagId = tagIds.get(t.slug);
        return tagId ? [{ gameId: id, tagId }] : [];
      });
      if (tagRows.length) await tx.insert(gameTags).values(tagRows).onConflictDoNothing();
    }
    return created;
  });
}

/** Sets parent_game_id for every game whose provider parent has now been imported. */
export async function linkParents(db: DbOrTx, provider: string) {
  const result = await db.execute(sql`
    update ${games} g
    set parent_game_id = parent.game_id
    from ${gameExternalIds} child
    join ${gameExternalIds} parent
      on parent.provider = child.provider and parent.external_id = child.parent_external_id
    where child.game_id = g.id
      and child.provider = ${provider}
      and g.parent_game_id is distinct from parent.game_id
  `);
  return result.count;
}

export interface SyncResult {
  pages: number;
  games: number;
  created: number;
  linked: number;
}

/** Pulls games from a provider into our database: a full import, or only changes since a date. */
export async function syncCatalogue(
  db: Db,
  provider: GameProvider,
  options: { updatedSince?: Date; onPage?: (result: SyncResult) => void } = {},
): Promise<SyncResult> {
  const result: SyncResult = { pages: 0, games: 0, created: 0, linked: 0 };
  for await (const page of provider.fetchGames({ updatedSince: options.updatedSince })) {
    result.created += await storeGames(db, provider.name, page);
    result.pages++;
    result.games += page.length;
    options.onPage?.(result);
  }
  result.linked = await linkParents(db, provider.name);
  return result;
}

/** When the last sync from this provider happened, for incremental syncs. */
export async function lastSyncedAt(db: DbOrTx, provider: string): Promise<Date | null> {
  const [row] = await db
    .select({ at: sql<Date | null>`max(${gameExternalIds.syncedAt})` })
    .from(gameExternalIds)
    .where(eq(gameExternalIds.provider, provider));
  return row?.at ? new Date(row.at) : null;
}

/** Games whose parent has not been imported yet. Useful for spotting gaps. */
export async function countUnlinkedParents(db: DbOrTx, provider: string) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(gameExternalIds)
    .innerJoin(games, eq(games.id, gameExternalIds.gameId))
    .where(
      and(
        eq(gameExternalIds.provider, provider),
        isNotNull(gameExternalIds.parentExternalId),
        isNull(games.parentGameId),
      ),
    );
  return row?.n ?? 0;
}

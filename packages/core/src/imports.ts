import type { DbOrTx } from "@memcard/db";
import { games, libraryEntries, platforms, reviews, saves } from "@memcard/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { type GameSummary, getGamesByIds } from "./games.ts";
import type { ImportRow, ImportStatus } from "./import-file.ts";
import { recomputeGameStatsFor } from "./stats.ts";
import { isoDate, parse, ratingSchema } from "./validation.ts";

/**
 * Bringing a games list in from elsewhere (see import-file.ts for reading
 * the file). Matching finds each title in the catalogue; importing writes
 * what was confirmed, never over what the player already has: a game they've
 * logged or filed keeps its saves, ratings, reviews and status. Both run a
 * fixed number of statements however long the list, since the database may
 * be remote.
 */

/** How titles are compared: lower case, no ™/®, plain quotes and dashes, single spaces. */
export function normalizeTitle(title: string) {
  return title
    .toLowerCase()
    .replace(/[™®©]/g, "")
    .replace(/[‘’`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐-―]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/** Titles fuzzy-matched per import; the rest, if exact matching misses them, stay unmatched. */
export const MAX_FUZZY_MATCHES = 300;
/** How close a title must be (pg_trgm similarity) to be suggested when it isn't exact. */
const FUZZY_THRESHOLD = 0.55;

export interface ImportMatch {
  game: GameSummary;
  /** False when the title only looks alike: the player should check it. */
  exact: boolean;
}

type Wanted = { i: number; q: string; y: number | null };

async function matchQuery(db: DbOrTx, wanted: Wanted[], fuzzy: boolean) {
  if (wanted.length === 0) return [];
  const condition = fuzzy
    ? sql`lower(g.title) % t.q and similarity(lower(g.title), t.q) >= ${FUZZY_THRESHOLD}`
    : sql`lower(g.title) = t.q`;
  const order = fuzzy ? sql`similarity(lower(g.title), t.q) desc,` : sql``;
  return db.execute<{ i: number; id: string }>(sql`
    select t.i, m.id
      from jsonb_to_recordset(${JSON.stringify(wanted)}::jsonb) as t(i int, q text, y int)
      cross join lateral (
        select g.id from ${games} g
         where ${condition}
         order by ${order}
                  (t.y is not null and extract(year from g.first_released_on) = t.y) desc,
                  (g.cover_url is not null) desc,
                  g.popularity desc nulls last
         limit 1
      ) m`);
}

/** Finds each row's game: exact titles first (preferring the right year), then close ones. */
export async function matchImportRows(
  db: DbOrTx,
  rows: Pick<ImportRow, "title" | "year">[],
): Promise<(ImportMatch | null)[]> {
  const keys = new Map<string, Wanted>();
  const rowKey = rows.map((row) => {
    const q = normalizeTitle(row.title);
    const key = `${q}\u0000${row.year ?? ""}`;
    if (!keys.has(key)) keys.set(key, { i: keys.size, q, y: row.year });
    return key;
  });
  const wanted = [...keys.values()];

  const exact = await matchQuery(db, wanted, false);
  const found = new Map<number, { id: string; exact: boolean }>();
  for (const r of exact) found.set(Number(r.i), { id: r.id, exact: true });
  const missing = wanted.filter((w) => !found.has(w.i) && w.q.length >= 3);
  const fuzzy = await matchQuery(db, missing.slice(0, MAX_FUZZY_MATCHES), true);
  for (const r of fuzzy) found.set(Number(r.i), { id: r.id, exact: false });

  const summaries = new Map(
    (await getGamesByIds(db, [...new Set([...found.values()].map((f) => f.id))])).map((g) => [
      g.id,
      g,
    ]),
  );
  return rowKey.map((key) => {
    const hit = found.get((keys.get(key) as Wanted).i);
    const game = hit && summaries.get(hit.id);
    return game ? { game, exact: hit.exact } : null;
  });
}

const importStatus = z.enum(["playing", "finished", "paused", "dropped", "queued", "wishlist"]);

export const confirmedImportRowSchema = z
  .object({
    gameId: z.uuid(),
    status: importStatus,
    platform: z.string().trim().max(100).nullish(),
    rating: ratingSchema.nullish(),
    startedOn: isoDate.nullish(),
    finishedOn: isoDate.nullish(),
    review: z.string().trim().max(20_000).nullish(),
  })
  .transform((row) =>
    // An impossible order of dates keeps the finish date, as reading the file does.
    row.startedOn && row.finishedOn && row.startedOn > row.finishedOn
      ? { ...row, startedOn: null }
      : row,
  );
export const confirmedImportSchema = z.array(confirmedImportRowSchema).max(2000);
export type ConfirmedImportRow = z.input<typeof confirmedImportRowSchema>;

const PLAYTHROUGH = new Set<ImportStatus>(["playing", "finished", "paused", "dropped"]);

export interface ImportResult {
  /** Saves written (played games). */
  saved: number;
  /** Games filed in the queue or wishlist without a save. */
  listed: number;
  /** Rows left alone because the player already had the game. */
  alreadyThere: number;
}

/**
 * Writes confirmed rows: a save (with rating, dates and review) for games
 * that were played, a queue or wishlist entry for the rest. A game the player
 * already has, in their diary or their lists, is left exactly as it is.
 * Duplicate rows for one game: the first wins.
 */
export async function importRows(
  db: DbOrTx,
  userId: string,
  input: ConfirmedImportRow[],
): Promise<ImportResult> {
  const rows = parse(confirmedImportSchema, input);
  const firstPerGame = new Map<string, (typeof rows)[number]>();
  for (const row of rows) if (!firstPerGame.has(row.gameId)) firstPerGame.set(row.gameId, row);
  const unique = [...firstPerGame.values()];
  if (unique.length === 0) return { saved: 0, listed: 0, alreadyThere: rows.length };

  return db.transaction(async (tx) => {
    const ids = unique.map((r) => r.gameId);
    const [known, existingSaves, existingEntries, allPlatforms] = await Promise.all([
      tx.select({ id: games.id }).from(games).where(inArray(games.id, ids)),
      tx
        .selectDistinct({ gameId: saves.gameId })
        .from(saves)
        .where(and(eq(saves.userId, userId), inArray(saves.gameId, ids))),
      tx
        .select({ gameId: libraryEntries.gameId })
        .from(libraryEntries)
        .where(and(eq(libraryEntries.userId, userId), inArray(libraryEntries.gameId, ids))),
      tx.select({ id: platforms.id, name: platforms.name, slug: platforms.slug }).from(platforms),
    ]);
    const exists = new Set(known.map((g) => g.id));
    const hasSave = new Set(existingSaves.map((s) => s.gameId));
    const hasEntry = new Set(existingEntries.map((e) => e.gameId));
    const platformByName = new Map<string, string>();
    for (const p of allPlatforms) {
      platformByName.set(p.name.toLowerCase(), p.id);
      platformByName.set(p.slug.toLowerCase(), p.id);
    }

    const fresh = unique.filter(
      (r) => exists.has(r.gameId) && !hasSave.has(r.gameId) && !hasEntry.has(r.gameId),
    );
    const played = fresh.filter((r) => PLAYTHROUGH.has(r.status));

    const inserted = played.length
      ? await tx
          .insert(saves)
          .values(
            played.map((r) => ({
              userId,
              gameId: r.gameId,
              platformId: r.platform
                ? (platformByName.get(r.platform.toLowerCase()) ?? null)
                : null,
              startedOn: r.startedOn ?? null,
              finishedOn: r.finishedOn ?? null,
              rating: r.rating ?? null,
            })),
          )
          .returning({ id: saves.id, gameId: saves.gameId })
      : [];
    const saveIdByGame = new Map(inserted.map((s) => [s.gameId, s.id]));
    const withReview = played.filter((r) => r.review && saveIdByGame.has(r.gameId));
    if (withReview.length)
      await tx.insert(reviews).values(
        withReview.map((r) => ({
          saveId: saveIdByGame.get(r.gameId) as string,
          body: r.review as string,
          hasSpoilers: false,
        })),
      );
    if (fresh.length)
      await tx
        .insert(libraryEntries)
        .values(fresh.map((r) => ({ userId, gameId: r.gameId, status: r.status })))
        .onConflictDoNothing();
    await recomputeGameStatsFor(
      tx,
      played.map((r) => r.gameId),
    );

    return {
      saved: played.length,
      listed: fresh.length - played.length,
      alreadyThere: rows.length - fresh.length,
    };
  });
}

/** Which of these games the player already has (a save or a list entry), so a preview can say so. */
export async function ownedGameIds(db: DbOrTx, userId: string, gameIds: string[]) {
  const ids = [...new Set(gameIds)];
  if (ids.length === 0) return new Set<string>();
  const [withSave, listed] = await Promise.all([
    db
      .selectDistinct({ gameId: saves.gameId })
      .from(saves)
      .where(and(eq(saves.userId, userId), inArray(saves.gameId, ids))),
    db
      .select({ gameId: libraryEntries.gameId })
      .from(libraryEntries)
      .where(and(eq(libraryEntries.userId, userId), inArray(libraryEntries.gameId, ids))),
  ]);
  return new Set([...withSave, ...listed].map((r) => r.gameId));
}

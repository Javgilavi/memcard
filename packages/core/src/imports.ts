import type { DbOrTx } from "@memcard/db";
import { games, libraryEntries, platforms, reviews, saves } from "@memcard/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { notFound } from "./errors.ts";
import { type GameSummary, getGamesByIds } from "./games.ts";
import type { ImportRow, ImportStatus } from "./import-file.ts";
import { assertWithinLimit } from "./limits.ts";
import { canPostPublicly } from "./standing.ts";
import { recomputeGameStatsFor } from "./stats.ts";
import { isoDate, latestAllowedDate, parse, ratingSchema } from "./validation.ts";

/**
 * Bringing a games list in from elsewhere (see import-file.ts for reading
 * the file). Matching finds each title in the catalogue; importing writes
 * what was confirmed, never over what the player already has: a game they've
 * logged or filed keeps its saves, ratings, reviews and status. Both run a
 * fixed number of statements however long the list, since the database may
 * be remote.
 */

/**
 * Titles are compared by memcard_title_key() in the database (lower case, no
 * ™/®/©, plain quotes and dashes, single spaces), applied to the catalogue
 * (indexed) and the file alike. This is the same fold, for grouping a file's
 * repeated titles before asking.
 */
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

/** Titles fuzzy-matched per import; past that, titles exact matching missed aren't searched. */
export const MAX_FUZZY_MATCHES = 200;
/** How close a title must be (pg_trgm similarity) to be suggested when it isn't exact. */
const FUZZY_THRESHOLD = 0.55;

export interface ImportMatch {
  game: GameSummary;
  /** False when the title only looks alike: the player should check it. */
  exact: boolean;
}

/** A row's match: a game, nothing found, or not looked for (past the fuzzy limit). */
export type ImportMatchResult = ImportMatch | null | "not-searched";

type Wanted = { i: number; q: string; y: number | null };

const ORDER = sql`(t.y is not null and extract(year from g.first_released_on) = t.y) desc,
                  (g.cover_url is not null) desc,
                  g.popularity desc nulls last`;

/** Exact: the indexed title key, one lookup per distinct title. */
function exactQuery(db: DbOrTx, wanted: Wanted[]) {
  return db.execute<{ i: number; id: string }>(sql`
    select t.i, m.id
      from jsonb_to_recordset(${JSON.stringify(wanted)}::jsonb) as t(i int, q text, y int)
      cross join lateral (
        select g.id from ${games} g
         where memcard_title_key(g.title) = memcard_title_key(t.q)
         order by ${ORDER}
         limit 1
      ) m`);
}

/**
 * Close: trigram similarity, with the threshold raised so the index skips poor
 * candidates. The setting is put back afterwards, so a caller's transaction
 * (where it would outlive this savepoint) keeps search's usual threshold.
 */
function fuzzyQuery(db: DbOrTx, wanted: Wanted[]) {
  return db.transaction(async (tx) => {
    const [previous] = await tx.execute<{ value: string | null }>(
      // Missing until pg_trgm is first used on this connection, so read it leniently.
      sql`select current_setting('pg_trgm.similarity_threshold', true) as value`,
    );
    await tx.execute(
      sql`select set_config('pg_trgm.similarity_threshold', ${String(FUZZY_THRESHOLD)}, true)`,
    );
    const rows = await tx.execute<{ i: number; id: string }>(sql`
      select t.i, m.id
        from jsonb_to_recordset(${JSON.stringify(wanted)}::jsonb) as t(i int, q text, y int)
        cross join lateral (
          select g.id from ${games} g
           where lower(g.title) % memcard_title_key(t.q)
           order by similarity(lower(g.title), memcard_title_key(t.q)) desc, ${ORDER}
           limit 1
        ) m`);
    await tx.execute(
      sql`select set_config('pg_trgm.similarity_threshold', ${previous?.value || "0.3"}, true)`,
    );
    return rows;
  });
}

/** Finds each row's game: exact titles first (preferring the right year), then close ones. */
export async function matchImportRows(
  db: DbOrTx,
  rows: Pick<ImportRow, "title" | "year">[],
): Promise<ImportMatchResult[]> {
  const keys = new Map<string, Wanted>();
  const rowKey = rows.map((row) => {
    const key = `${normalizeTitle(row.title)}\u0000${row.year ?? ""}`;
    if (!keys.has(key)) keys.set(key, { i: keys.size, q: row.title, y: row.year });
    return key;
  });
  const wanted = [...keys.values()];

  const found = new Map<number, { id: string; exact: boolean }>();
  if (wanted.length)
    for (const r of await exactQuery(db, wanted)) found.set(Number(r.i), { id: r.id, exact: true });
  const missing = wanted.filter((w) => !found.has(w.i) && normalizeTitle(w.q).length >= 3);
  const searched = missing.slice(0, MAX_FUZZY_MATCHES);
  const notSearched = new Set(missing.slice(MAX_FUZZY_MATCHES).map((w) => w.i));
  if (searched.length)
    for (const r of await fuzzyQuery(db, searched))
      found.set(Number(r.i), { id: r.id, exact: false });

  const summaries = new Map(
    (await getGamesByIds(db, [...new Set([...found.values()].map((f) => f.id))])).map((g) => [
      g.id,
      g,
    ]),
  );
  return rowKey.map((key) => {
    const i = (keys.get(key) as Wanted).i;
    if (notSearched.has(i)) return "not-searched";
    const hit = found.get(i);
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
    /** The player picked this game in the preview, rather than matching finding it. */
    byHand: z.boolean().optional(),
  })
  // The same rule as logging by hand, so an imported save stays editable.
  .refine((row) => [row.startedOn, row.finishedOn].every((d) => !d || d <= latestAllowedDate()), {
    message: "Dates can't be in the future",
    path: ["finishedOn"],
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
  /** Rows left alone because the player already had the game, or repeated one. */
  alreadyThere: number;
  /**
   * Of the rows written, how many were games the player picked by hand. A pick
   * repeating a game an earlier row has counts as `alreadyThere` instead.
   */
  byHand: number;
  /** Rows whose game isn't in the catalogue (removed since the preview, or a bad id). */
  unknown: number;
  /** Reviews left out: they're public, and the account is suspended or hasn't verified its email. */
  reviewsHeld: number;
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
  const parsed = parse(confirmedImportSchema, input);
  await assertWithinLimit(db, userId, "import");
  // Imported reviews are public like any other: an unverified or suspended account imports
  // everything else.
  const withReviews = parsed.filter((r) => r.review).length;
  const holdReviews = withReviews > 0 && !(await canPostPublicly(db, userId));
  const rows = holdReviews ? parsed.map((r) => ({ ...r, review: null })) : parsed;
  const reviewsHeld = holdReviews ? withReviews : 0;
  const firstPerGame = new Map<string, (typeof rows)[number]>();
  for (const row of rows) if (!firstPerGame.has(row.gameId)) firstPerGame.set(row.gameId, row);
  const unique = [...firstPerGame.values()];
  const now = new Date();
  if (unique.length === 0)
    return { saved: 0, listed: 0, alreadyThere: rows.length, byHand: 0, unknown: 0, reviewsHeld };

  return db.transaction(async (tx) => {
    // One import per player at a time: two at once (two tabs, a retry) would both see
    // the games as new and log them twice.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`import:${userId}`}))`);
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
      tx
        .select({
          id: platforms.id,
          name: platforms.name,
          slug: platforms.slug,
          abbreviation: platforms.abbreviation,
        })
        .from(platforms),
    ]);
    const exists = new Set(known.map((g) => g.id));
    const hasSave = new Set(existingSaves.map((s) => s.gameId));
    const hasEntry = new Set(existingEntries.map((e) => e.gameId));
    const platformByName = new Map<string, string>();
    for (const p of allPlatforms) {
      for (const name of [p.name, p.slug, p.abbreviation])
        if (name) platformByName.set(name.toLowerCase(), p.id);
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
              importedAt: now,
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

    const unknown = rows.filter((r) => !exists.has(r.gameId)).length;
    return {
      saved: played.length,
      listed: fresh.length - played.length,
      alreadyThere: rows.length - fresh.length - unknown,
      byHand: fresh.filter((r) => r.byHand).length,
      unknown,
      reviewsHeld,
    };
  });
}

/**
 * A game the player picked by hand in a preview: the id is checked against
 * the catalogue (it came from the browser), and the preview learns whether
 * they already have it.
 */
export async function getImportChoice(
  db: DbOrTx,
  userId: string,
  gameId: string,
): Promise<{ game: GameSummary; owned: boolean }> {
  const id = parse(z.uuid(), gameId);
  const [game] = await getGamesByIds(db, [id]);
  if (!game) throw notFound("Game");
  const owned = await ownedGameIds(db, userId, [id]);
  return { game, owned: owned.has(id) };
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

import { gunzipSync, gzipSync } from "node:zlib";
import { daysKept, listPlayersTables, makeBackup, restoreBackup } from "@memcard/db/backup";
import {
  authSessions,
  companies,
  gameCompanies,
  gameExternalIds,
  gameGenres,
  gameLinks,
  genres,
  users,
} from "@memcard/db/schema";
import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { addComment, createList, follow, logSave, putMediaFile, setStatus } from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

/** Every row of every table, as Postgres writes it. */
async function everything() {
  const tables = await db.execute<{ name: string }>(
    sql`select tablename as name from pg_tables where schemaname = 'public'`,
  );
  const found: Record<string, string[]> = {};
  for (const { name } of tables) {
    const rows = await db.execute<{ row: string }>(
      sql`select t::text as row from ${sql.identifier(name)} t order by 1`,
    );
    if (rows.length > 0) found[name] = rows.map(({ row }) => row);
  }
  return found;
}

/** A game with what the catalogue knows about it. */
async function gameWithDetails(slug: string) {
  const [genre] = await db
    .insert(genres)
    .values({ slug: `genre-${slug}`, name: `Genre of ${slug}` })
    .returning();
  const [studio] = await db
    .insert(companies)
    .values({ slug: `studio-${slug}`, name: `Studio of ${slug}` })
    .returning();
  if (!genre || !studio) throw new Error("not added");
  const game = await insertGame(db, { slug, title: slug, primaryGenreId: genre.id });
  const gameId = game.id;
  await db.insert(gameGenres).values({ gameId, genreId: genre.id });
  await db.insert(gameCompanies).values({ gameId, companyId: studio.id, role: "developer" });
  await db.insert(gameExternalIds).values({ gameId, provider: "steam", externalId: slug });
  await db.insert(gameLinks).values({ gameId, kind: "steam", url: `https://example.test/${slug}` });
  return game;
}

describe("a copy of what players made", () => {
  it("brings everything back, with the games it's about", async () => {
    const ana = await insertUser(db, { name: "Ana\tde la Ó 🎮" });
    const ben = await insertUser(db);
    const [hades, celeste] = [await gameWithDetails("hades"), await gameWithDetails("celeste")];
    const save = await logSave(db, ana.id, {
      gameId: hades.id,
      rating: 9,
      finishedOn: "2026-12-20",
      // What would end the rows early, if a copy took it literally.
      review: { body: 'A tab\there, \\N, "quotes"\n\\.\nand the end.' },
    });
    await addComment(db, ben.id, { saveId: save.id }, { body: "Same!" });
    await follow(db, ben.id, ana.id);
    await createList(db, ben.id, { title: "Later" }, celeste.id);
    await putMediaFile(db, "ana.webp", Buffer.from([0, 10, 92, 46, 10, 255]));
    // Links that expire, and how often each player did something in the last hour.
    const { auth_verifications: _, ...before } = await everything();

    const { file, players } = await makeBackup(db);
    expect(players).toBe(2);
    await resetDb(db);
    await restoreBackup(db, file);
    expect(await everything()).toEqual(before);
  });

  it("leaves out games nobody has anything about, and what would let someone in", async () => {
    const ana = await insertUser(db);
    await setStatus(db, ana.id, (await gameWithDetails("hades")).id, "queued");
    await gameWithDetails("nobody-played-it");
    await db.insert(authSessions).values({
      id: "session",
      userId: ana.id,
      token: "let-me-in",
      expiresAt: new Date(Date.now() + 60_000),
    });
    const copy = gunzipSync((await makeBackup(db)).file).toString();
    expect(copy).toContain("\thades\t");
    expect(copy).toContain("Studio of hades");
    expect(copy).not.toContain("\tnobody-played-it\t");
    expect(copy).not.toContain("Studio of nobody-played-it");
    expect(copy).not.toContain("let-me-in");
  });

  it("only goes into an empty database, and whole or not at all", async () => {
    await insertUser(db);
    const { file } = await makeBackup(db);
    await expect(restoreBackup(db, file)).rejects.toThrow("already players or games");
    await resetDb(db);
    const cut = gzipSync(gunzipSync(file).subarray(0, -20));
    await expect(restoreBackup(db, cut)).rejects.toThrow("cut short");
    expect(await db.$count(users)).toBe(0);
    await restoreBackup(db, file);
    expect(await db.$count(users)).toBe(1);
  });

  it("takes whole every table that players fill", async () => {
    // A new table is here by itself. If it's about games and not players, it goes with the
    // catalogue instead (CATALOGUE in packages/db/src/backup.ts), or the copy takes every game.
    expect(await listPlayersTables(db)).toEqual([
      "auth_accounts",
      "community_bookmarks",
      "community_helpful",
      "community_notifications",
      "community_replies",
      "community_reports",
      "community_thread_follows",
      "community_threads",
      "connected_accounts",
      "content_reports",
      "daily_challenges",
      "daily_progress",
      "daily_reminders",
      "discord_channels",
      "email_digests",
      "follows",
      "hidden_suggestions",
      "library_entries",
      "list_items",
      "list_likes",
      "lists",
      "media_files",
      "moderation_notices",
      "notifications",
      "oauth_client_resources",
      "oauth_clients",
      "oauth_consents",
      "oauth_resources",
      "play_sessions",
      "play_timers",
      "played_with",
      "playtime_snapshots",
      "profile_slots",
      "push_devices",
      "recommendations",
      "report_answers",
      "review_comment_reports",
      "review_comments",
      "review_likes",
      "reviews",
      "sale_alerts",
      "saves",
      "server_keys",
      "user_blocks",
      "user_suspensions",
      "users",
      "year_goals",
    ]);
  });

  it("is kept for a month, or for as long as they all fit", () => {
    const mb = 1024 * 1024;
    expect([1, 10, 25, 50, 400].map((size) => daysKept(size * mb))).toEqual([30, 30, 20, 10, 3]);
  });
});

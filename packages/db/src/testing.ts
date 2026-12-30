import { sql } from "drizzle-orm";
import { createDb, type Db } from "./index.ts";
import { games, users } from "./schema.ts";

/** Connects to TEST_DATABASE_URL. Tests share one database, so test files run serially. */
export function createTestDb(): Db {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set. See .env.example.");
  return createDb(url, { max: 2 });
}

export async function resetDb(db: Db) {
  const rows = await db.execute<{ tablename: string }>(
    sql`select tablename from pg_tables where schemaname = 'public'`,
  );
  const names = rows.map((r) => `"${r.tablename}"`).join(", ");
  if (names) await db.execute(sql.raw(`truncate ${names} restart identity cascade`));
}

let counter = 0;

export async function insertUser(db: Db, overrides: Partial<typeof users.$inferInsert> = {}) {
  counter += 1;
  const [user] = await db
    .insert(users)
    .values({
      id: `user_${counter}_${Date.now()}`,
      name: `Player ${counter}`,
      email: `player${counter}_${Date.now()}@example.test`,
      handle: `player${counter}`,
      ...overrides,
    })
    .returning();
  if (!user) throw new Error("insertUser failed");
  return user;
}

/** A game with cover art, since lists hide most games without it. Pass `coverUrl: null` for a bare one. */
export async function insertGame(db: Db, overrides: Partial<typeof games.$inferInsert> = {}) {
  counter += 1;
  const [game] = await db
    .insert(games)
    .values({
      slug: `game-${counter}`,
      title: `Game ${counter}`,
      coverUrl: `/covers/test-${counter}.webp`,
      ...overrides,
    })
    .returning();
  if (!game) throw new Error("insertGame failed");
  return game;
}

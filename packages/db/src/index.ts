import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.ts";

export { schema };

/** Seconds an unused connection stays open on Vercel; each burst of requests keeps the function up this much longer. */
const VERCEL_IDLE_SECONDS = 3;

export function createDb(url: string, options: { max?: number; serverless?: boolean } = {}) {
  const client = postgres(url, {
    max: options.max ?? 10,
    // Give up on a database that doesn't answer well before the visitor does (default 30).
    connect_timeout: 10,
    ...(options.serverless ? { idle_timeout: VERCEL_IDLE_SECONDS } : {}),
    onnotice: () => {},
    // Transaction-mode poolers (Neon's "-pooler" host) can't keep named prepared statements.
    prepare: !url.includes("-pooler."),
  });
  // Vercel freezes a function between requests. A connection left open is cut meanwhile by the
  // other side, and the next query on it fails (CONNECTION_CLOSED, ETIMEDOUT). This keeps the
  // function awake just long enough for unused connections to close. Does nothing elsewhere.
  if (options.serverless) attachDatabasePool(client);
  const db = drizzle(client, { schema, casing: "snake_case" });
  return Object.assign(db, { close: () => client.end() });
}

export type Db = ReturnType<typeof createDb>;
/** A database handle or an open transaction; core functions accept either. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;

let shared: Db | undefined;

/** Process-wide connection pool, created on first use from DATABASE_URL. */
export function getDb(): Db {
  if (!shared) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");
    shared = createDb(url, { serverless: Boolean(process.env.VERCEL) });
  }
  return shared;
}

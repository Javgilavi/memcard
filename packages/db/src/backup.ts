import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { gunzipSync, gzipSync } from "node:zlib";
import type postgres from "postgres";
import type { Db } from "./index.ts";

/**
 * A copy of what players made, to get it back if the database is lost: docs/deploy.md, "Backups".
 * One compressed SQL file that `pnpm db:restore` (or psql) puts into an empty database.
 *
 * The catalogue stays out, because the imports bring it back. The games players have something
 * about do go: with their ids, so that diaries still point at them, and with their stores' ids, so
 * that an import recognises them instead of adding them again.
 */

/** Half of what Vercel's free plan stores: room for the copies of a month, or fewer once they grow. */
const ROOM = 500 * 1024 * 1024;
/** How many days a copy this big is kept, one being made every day. */
export const daysKept = (bytes: number) => Math.min(30, Math.max(3, Math.floor(ROOM / bytes)));

/** Worth nothing tomorrow, or a way in: after a restore everyone signs in again. */
const LEFT_OUT = [
  "auth_jwks",
  "auth_sessions",
  "auth_verifications",
  "game_sales",
  "oauth_access_tokens",
  "oauth_client_assertions",
  "oauth_refresh_tokens",
];

const ofPlayedGames = (played: string) => `game_id in (${played})`;
const all = () => "true";

/** Which rows of the catalogue go, given a query for the games players have something about. */
const CATALOGUE: Record<string, (played: string) => string> = {
  catalogue_exclusions: all,
  companies: (played) =>
    `id in (select company_id from game_companies where ${ofPlayedGames(played)})`,
  game_companies: ofPlayedGames,
  game_external_ids: ofPlayedGames,
  game_genres: ofPlayedGames,
  game_links: ofPlayedGames,
  game_platforms: ofPlayedGames,
  game_series: ofPlayedGames,
  game_stats: ofPlayedGames,
  game_tags: ofPlayedGames,
  games: (played) => `id in (${played})`,
  genres: all,
  platforms: all,
  series: all,
  tags: all,
};

type Sql = postgres.TransactionSql;

interface Table {
  name: string;
  /** Quoted, ready for a query. */
  columns: string[];
  /** The tables it points at: they go in first. */
  parents: string[];
  /** Its columns that point at a game. */
  games: string[];
}

/** Every table, each after the ones it points at. */
async function listTables(sql: Sql): Promise<Table[]> {
  const rows = await sql<Table[]>`
    select c.relname::text as name,
           array(select quote_ident(a.attname) from pg_attribute a
                  where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
                  order by a.attnum) as columns,
           array(select distinct p.relname::text from pg_constraint k
                  join pg_class p on p.oid = k.confrelid
                  where k.conrelid = c.oid and k.contype = 'f' and k.confrelid <> c.oid) as parents,
           array(select quote_ident(a.attname) from pg_constraint k
                  join pg_attribute a on a.attrelid = k.conrelid and a.attnum = any(k.conkey)
                  where k.conrelid = c.oid and k.contype = 'f'
                    and k.confrelid = 'public.games'::regclass) as games
      from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
     order by c.relname`;
  const sorted: Table[] = [];
  const waiting = new Map(rows.map((table) => [table.name, table]));
  while (waiting.size > 0) {
    const ready = [...waiting.values()].filter((t) => !t.parents.some((p) => waiting.has(p)));
    if (ready.length === 0) throw new Error("Tables point at each other in a circle");
    for (const table of ready) {
      sorted.push(table);
      waiting.delete(table.name);
    }
  }
  return sorted;
}

const isCopied = (table: Table) => !LEFT_OUT.includes(table.name);

/** The tables that go whole because players fill them. A test lists them: a new one is a decision. */
export async function listPlayersTables(db: Db) {
  const tables = await db.$client.begin("read only", listTables);
  return tables
    .filter((t) => isCopied(t) && !(t.name in CATALOGUE))
    .map((t) => t.name)
    .sort();
}

export interface Backup {
  /** The gzipped SQL. */
  file: Buffer;
  players: number;
}

/** Copies what players made, all of it as it was at one moment. */
export async function makeBackup(db: Db, now = new Date()): Promise<Backup> {
  return db.$client.begin("isolation level repeatable read read only", async (sql) => {
    const tables = (await listTables(sql)).filter(isCopied);
    const played = tables
      .filter((table) => !(table.name in CATALOGUE))
      .flatMap((table) =>
        table.games.map(
          (column) => `select ${column} from "${table.name}" where ${column} is not null`,
        ),
      )
      .join(" union ");
    const [counted] = await sql<{ players: number }[]>`select count(*)::int as players from users`;
    const players = counted?.players ?? 0;

    const parts: Buffer[] = [
      Buffer.from(`-- memcard: what ${players} players made, on ${now.toISOString()}
-- For an empty database with the same migrations: pnpm db:restore <this file>, or
--   gunzip -c <this file> | psql "$DATABASE_URL"
\\set ON_ERROR_STOP on
begin;
do $$ begin
  if exists (select 1 from users) or exists (select 1 from games) then
    raise exception 'There are already players or games in this database';
  end if;
end $$;
`),
    ];
    for (const { name, columns } of tables) {
      const which = CATALOGUE[name]?.(played) ?? "true";
      const list = columns.join(", ");
      const rows: Buffer[] = [];
      const copy = `copy (select ${list} from "${name}" where ${which}) to stdout`;
      for await (const chunk of await sql.unsafe(copy).readable()) rows.push(chunk);
      if (rows.length === 0) continue;
      parts.push(Buffer.from(`copy "${name}" (${list}) from stdin;\n`), ...rows, END);
    }
    parts.push(Buffer.from("commit;\n"));
    return { file: gzipSync(Buffer.concat(parts)), players };
  });
}

/** Ends a table's rows. None can look like it: Postgres writes a backslash as two. */
const END = Buffer.from("\\.\n");
const COPY = /^copy ".+" \(.+\) from stdin;$/;

/** Puts a copy into an empty database that has its tables: all of it, or nothing. */
export async function restoreBackup(db: Db, file: Buffer) {
  const text = gunzipSync(file);
  await db.$client.begin(async (sql) => {
    const [full] = await sql`select 1 from users union all select 1 from games limit 1`;
    if (full) throw new Error("There are already players or games in this database");
    let at = 0;
    while (at < text.length) {
      const next = text.indexOf("\n", at) + 1 || text.length;
      const line = text.toString("utf8", at, next).trimEnd();
      at = next;
      if (!COPY.test(line)) continue;
      // The first line that is only the mark: right away, or after a row's end.
      const end = text.indexOf(`\n${END}`, at - 1) + 1;
      if (end === 0) throw new Error("The copy is cut short");
      const into = await sql.unsafe(line.replace(/;$/, "")).writable();
      await pipeline(Readable.from([text.subarray(at, end)]), into);
      at = end + END.length;
    }
  });
}

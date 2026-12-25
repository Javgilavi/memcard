import type { DbOrTx } from "@memcard/db";
import { gameStats, games } from "@memcard/db/schema";
import { asc, eq, type SQL, sql } from "drizzle-orm";
import { browseOrder, listed } from "./browse.ts";
import { type GameSummary, isOut, normalizeSearchText, summaryColumns } from "./games.ts";

/**
 * Games that belong together and have a page of their own: a studio's (studios.ts) or a series'
 * (series.ts). Those pages show every game we know of, cover art or not: whoever counts how many
 * they've played needs them all. DLC and expansions are part of their game, like everywhere else.
 */

export const GROUP_SORTS = ["popular", "newest", "oldest"] as const;
export type GroupSort = (typeof GROUP_SORTS)[number];

export interface GroupBrief {
  slug: string;
  name: string;
  games: number;
}

export interface GroupYears {
  /** The years the first and last of the games came out, when we know any date. */
  from: number | null;
  to: number | null;
}

/** For queries that join `games`: how many there are, each once. */
export const countGames = sql<number>`(count(distinct ${games.id}))::int`;
const yearOut = (of: "min" | "max") => sql<number | null>`extract(year from ${sql.raw(of)}(
  ${games.firstReleasedOn}) filter (where ${isOut}))::int`;
export const groupYears = { from: yearOut("min"), to: yearOut("max") };

/** Some games, a page at a time. `chosen` is a query that gives their ids. */
export async function listGroupGames(
  db: DbOrTx,
  chosen: SQL,
  { sort, limit = 60, offset = 0 }: { sort: GroupSort; limit?: number; offset?: number },
): Promise<GameSummary[]> {
  return db
    .select(summaryColumns)
    .from(games)
    .leftJoin(gameStats, eq(gameStats.gameId, games.id))
    .where(sql`${games.id} in (${chosen})`)
    .orderBy(...browseOrder(sort), asc(games.id))
    .limit(limit)
    .offset(offset);
}

/**
 * Studios or series by name, the closest first. Any word of it will do ("software" finds id
 * Software and Bethesda Softworks), and spaces don't matter: "from software" is FromSoftware.
 *
 * `groups` is the table they're in; `members` says which `game_id` is in which `group_id`.
 */
export async function searchGroups(
  db: DbOrTx,
  { groups, members, atLeast = 1 }: { groups: SQL; members: SQL; atLeast?: number },
  query: string,
  limit: number,
): Promise<GroupBrief[]> {
  // As in the end of an address, where names are plain letters and dashes.
  const text = normalizeSearchText(query.slice(0, 100))
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (text.length < 2) return [];
  const joined = text.replaceAll("-", "");
  // Thousands are called something with "studio" or "games": counting is for the closest few.
  const rows = await db.execute<GroupBrief & Record<string, unknown>>(sql`
    with close as (
      select id, slug, name, replace(slug, '-', '') = ${joined} as exact
        from ${groups} named
       where replace(slug, '-', '') like ${`${joined}%`} or slug like ${`%-${text}%`}
       order by exact desc, length(slug), slug
       limit 200)
    select close.slug, close.name, ${countGames} as games
      from close
      join (${members}) member on member.group_id = close.id
      join ${games} on ${games.id} = member.game_id and ${listed}
     group by close.id, close.slug, close.name, close.exact
    having ${countGames} >= ${atLeast}
     order by close.exact desc, games desc, close.name
     limit ${limit}`);
  return rows.map(({ slug, name, games }) => ({ slug, name, games }));
}

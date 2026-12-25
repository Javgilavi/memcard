import type { DbOrTx } from "@memcard/db";
import { gameSeries, games, series } from "@memcard/db/schema";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { listed } from "./browse.ts";
import { stillToCome } from "./calendar.ts";
import {
  countGames,
  type GroupBrief,
  type GroupSort,
  type GroupYears,
  groupYears,
  listGroupGames,
  searchGroups,
} from "./game-groups.ts";
import { type GameSummary, hasOnlyYear, summaryColumns } from "./games.ts";
import { countPlayed, playedGames } from "./played.ts";

/**
 * Games that belong together, "The Legend of Zelda" or "Dark Souls". Which ones do comes from
 * Wikidata (catalogue/series.ts). A game can be in several: Super Mario Odyssey is in Super Mario
 * and in Mario. One game alone, or one and its DLC, isn't a series.
 */
const AT_LEAST = 2;
const enough = sql`${countGames} >= ${AT_LEAST}`;

export interface SeriesBrief extends GroupBrief {
  id: string;
}

export interface Series extends SeriesBrief, GroupYears {
  /** Of its games, those that aren't still to come. */
  out: number;
}

const briefColumns = { id: series.id, slug: series.slug, name: series.name, games: countGames };
const itsGames = eq(gameSeries.seriesId, series.id);
const listedGame = and(eq(games.id, gameSeries.gameId), listed);
const countOut = sql<number>`(count(distinct ${games.id}) filter (
  where coalesce(${games.firstReleasedOn}, current_date) <= current_date))::int`;

/** A series by the last part of its address, or null when there's none with games to show. */
export async function getSeries(db: DbOrTx, slug: string): Promise<Series | null> {
  const [found] = await db
    .select({ ...briefColumns, ...groupYears, out: countOut })
    .from(series)
    .innerJoin(gameSeries, itsGames)
    .innerJoin(games, listedGame)
    .where(eq(series.slug, slug))
    .groupBy(series.id)
    .having(enough);
  return found ?? null;
}

/** The series a game is in, the one with the fewest games first: those have most in common. */
export async function listSeriesOf(db: DbOrTx, gameId: string): Promise<SeriesBrief[]> {
  const theirs = db
    .select({ id: gameSeries.seriesId })
    .from(gameSeries)
    .where(eq(gameSeries.gameId, gameId));
  return db
    .select(briefColumns)
    .from(series)
    .innerJoin(gameSeries, itsGames)
    .innerJoin(games, listedGame)
    .where(inArray(series.id, theirs))
    .groupBy(series.id)
    .having(enough)
    .orderBy(asc(countGames), asc(series.name));
}

const gamesOf = (seriesId: string) => sql`
  select ${games.id} from ${gameSeries} join ${games} on ${games.id} = ${gameSeries.gameId}
   where ${and(eq(gameSeries.seriesId, seriesId), listed)}`;

/** A series' games, a page at a time, in the order they came out unless told otherwise. */
export const listSeriesGames = (
  db: DbOrTx,
  seriesId: string,
  { sort = "oldest", ...page }: { sort?: GroupSort; limit?: number; offset?: number } = {},
) => listGroupGames(db, gamesOf(seriesId), { sort, ...page });

/** Its best-known games other than one of them, in the order they came out, for that one's page. */
export async function listRestOfSeries(
  db: DbOrTx,
  seriesId: string,
  gameId: string,
  limit = 12,
): Promise<GameSummary[]> {
  const known = await listSeriesGames(db, seriesId, { sort: "popular", limit: limit + 1 });
  const out = (game: GameSummary) => game.firstReleasedOn ?? "9999";
  return known
    .filter((game) => game.id !== gameId)
    .slice(0, limit)
    .sort((a, b) => out(a).localeCompare(out(b)) || a.title.localeCompare(b.title));
}

/** What's next: its games still to come, soonest first, then those known only by their year. */
export async function listSeriesToCome(
  db: DbOrTx,
  seriesId: string,
  today: string,
  limit = 6,
): Promise<GameSummary[]> {
  return db
    .select(summaryColumns)
    .from(games)
    .where(and(sql`${games.id} in (${gamesOf(seriesId)})`, stillToCome(today)))
    .orderBy(hasOnlyYear, asc(games.firstReleasedOn), desc(games.popularity), asc(games.id))
    .limit(limit);
}

/** How many of a series' games a player has played, and what they think of them. */
export const countPlayedOfSeries = (db: DbOrTx, userId: string, seriesId: string) =>
  countPlayed(db, userId, gamesOf(seriesId));

/** Series by any word of their name, the closest first. */
export const searchSeries = (db: DbOrTx, query: string, limit = 4) =>
  searchGroups(
    db,
    {
      groups: sql`${series}`,
      members: sql`select game_id, series_id as group_id from ${gameSeries}`,
      atLeast: AT_LEAST,
    },
    query,
    limit,
  );

/**
 * The series a player has played most games of, and how many of them. Of two in which those are the
 * same games, only the smaller: whoever has only played Super Mario needn't be told of Mario too.
 */
export async function listTopSeries(
  db: DbOrTx,
  userId: string,
  limit = 8,
): Promise<(GroupBrief & { played: number })[]> {
  const rows = await db.execute<{ slug: string; name: string; played: number; games: number }>(sql`
    with mine as (
      select ${gameSeries.seriesId} as id, count(*)::int as played,
             array_agg(${games.id} order by ${games.id}) as which
        from ${playedGames(userId)} p
        join ${gameSeries} on ${gameSeries.gameId} = p.game_id
        join ${games} on ${listedGame}
       group by 1
      having count(*) > 1
       -- Some will turn out to be the same games. Counting all of hundreds of series takes a while.
       order by 2 desc, 1
       limit ${limit * 5}),
    counted as (
      select distinct on (mine.which) s.slug, s.name, mine.played,
             (select count(*)::int from ${gameSeries} join ${games} on ${listedGame}
               where ${gameSeries.seriesId} = mine.id) as games
        from mine join ${series} s on s.id = mine.id
       order by mine.which, games, s.name)
    select slug, name, played, games from counted
     order by played desc, games, name
     limit ${limit}`);
  return rows.map(({ slug, name, played, games }) => ({ slug, name, played, games }));
}

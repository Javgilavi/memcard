import type { Db } from "@memcard/db";
import { gameExternalIds, gameSeries, series } from "@memcard/db/schema";
import { sql } from "drizzle-orm";
import type { GameProvider, InSeries } from "./types.ts";

/**
 * The source that knows every series. What it no longer says is taken away; the curated games only
 * name some of theirs, so that a new database has a few.
 */
const KNOWS_ALL_SERIES = "wikidata";

/**
 * Stores which games belong together, by their provider's ids. A series needs two games we have:
 * one alone isn't worth a page. A curated game keeps what the seed says and gets the rest too.
 *
 * All at once, in a fixed number of statements: tens of thousands of games, often in a remote
 * database. Returns how many games are in how many series now, and the largest of those for the
 * job's log: a name that looks wrong there is wrong for many games.
 */
export async function storeSeries(db: Db, provider: string, found: InSeries[]) {
  return db.transaction(async (tx) => {
    const rows = found.map(({ externalId, series: { slug, name } }) => ({
      externalId,
      slug,
      name,
    }));
    await tx.execute(sql`
      create temp table wanted (game_id uuid not null, slug text not null, name text not null)
      on commit drop`);
    await tx.execute(sql`
      insert into wanted
      select e.game_id, v.slug, min(v.name)
        from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
               as v("externalId" text, slug text, name text)
        join ${gameExternalIds} e on e.provider = ${provider} and e.external_id = v."externalId"
       group by e.game_id, v.slug`);
    await tx.execute(sql`
      delete from wanted where slug in (select slug from wanted group by slug having count(*) = 1)`);
    if (provider === KNOWS_ALL_SERIES) {
      const [before] = await tx.execute<{ wanted: number; stored: number }>(sql`
        select (select count(*)::int from wanted) as wanted,
               (select count(*)::int from ${gameSeries}) as stored`);
      // Half of them gone from one week to the next is an answer cut short, not news.
      if (before && before.wanted * 2 < before.stored)
        throw new Error(`Only ${before.wanted} games in series, of the ${before.stored} there are`);
      await tx.execute(sql`
        delete from ${gameSeries} t
         using ${series} s, ${gameExternalIds} e
         where s.id = t.series_id and e.game_id = t.game_id and e.provider = ${provider}
           and not exists (select 1 from ${gameExternalIds} o
                            where o.game_id = t.game_id and o.provider = 'seed')
           and not exists (select 1 from wanted w where w.game_id = t.game_id and w.slug = s.slug)`);
    }
    await tx.execute(sql`
      insert into ${series} (slug, name) select slug, min(name) from wanted group by slug
      on conflict (slug) do nothing`);
    await tx.execute(sql`
      insert into ${gameSeries} (game_id, series_id)
      select w.game_id, s.id from wanted w join ${series} s on s.slug = w.slug
      on conflict do nothing`);
    await tx.execute(sql`
      delete from ${series} s
       where not exists (select 1 from ${gameSeries} t where t.series_id = s.id)`);
    const [now] = await tx.execute<{ series: number; games: number }>(sql`
      select (select count(*)::int from ${series}) as series,
             (select count(distinct game_id)::int from ${gameSeries}) as games`);
    const largest = await tx.execute<{ name: string; games: number }>(sql`
      select s.name, count(*)::int as games from ${series} s
        join ${gameSeries} t on t.series_id = s.id
       group by s.id order by 2 desc, 1 limit 20`);
    return { series: 0, games: 0, ...now, largest: largest.map((one) => ({ ...one })) };
  });
}

/**
 * Brings the series a provider knows, for the games already imported from it. A step of its own:
 * whatever happens to it, the games are there.
 */
export async function syncSeries(db: Db, provider: GameProvider) {
  return provider.fetchSeries ? storeSeries(db, provider.name, await provider.fetchSeries()) : null;
}

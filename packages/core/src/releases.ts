import type { DbOrTx } from "@memcard/db";
import {
  gameExternalIds,
  gameLinks,
  gamePlatforms,
  games,
  libraryEntries,
  notifications,
  platforms,
} from "@memcard/db/schema";
import { sql } from "drizzle-orm";
import { utcDay } from "./daily.ts";
import { dayAfter, onlyYear } from "./release-dates.ts";

/**
 * Games coming out: their dates kept true, and a notice to everyone who was waiting for one.
 *
 * Most dates come from Wikidata, where many games to come only have a year and a delay can take
 * weeks to appear. Steam knows better about the games it sells, so it's asked: once a day about
 * every game that may still change (`refreshReleases`), and on the day itself about those someone
 * waits for (`tellReleases`), as a date that has come doesn't mean that the game has.
 */

/** What a store says about a game's release. */
export interface StoreRelease {
  /** It can be played already, early access included. */
  out: boolean;
  /**
   * The day it came or will come out (YYYY-MM-DD), 31 December when the store only shows the year
   * (`onlyYear`), or null when it says no date.
   */
  on: string | null;
  /** The moment it came out there. */
  at: Date | null;
}

/** Asks Steam about games, by their app ids. It leaves out those it doesn't know. */
export type AskSteam = (appIds: number[]) => Promise<Map<number, StoreRelease>>;

/** How long after a release it's still news. */
const NEWS_DAYS = 7;

/** How long after its date a game's date may still turn out to be wrong: longer if someone waits. */
const UNSETTLED_DAYS = 14;
const AWAITED_DAYS = 365;

type Candidate = {
  id: string;
  kept: string | null;
  app: number | null;
  /** It's for consoles too, so it may be out there and not on Steam. */
  consoles: boolean;
};

const candidate = sql`
  g.id, g.first_released_on::text as kept,
  (select substring(l.url from '/app/(\\d{1,9})')::int from ${gameLinks} l
    where l.game_id = g.id and l.kind = 'steam') as app,
  exists (select 1 from ${gamePlatforms} gp join ${platforms} p on p.id = gp.platform_id
           where gp.game_id = g.id and p.slug not in ('win', 'mac', 'linux')) as consoles`;

/** On someone's list of games to play, whether they have it yet or not. */
const waiting = sql`le.status in ('wishlist', 'queued')`;

/**
 * The date to keep for a game once Steam has been asked, or undefined to leave it. Steam wins
 * where it's surer: about the games it has out, and about when the others will be. What someone
 * else knows better stays: the day when Steam only says the year, or an earlier release on a
 * console.
 */
export function betterDate(
  { kept, consoles }: Pick<Candidate, "kept" | "consoles">,
  steam: Pick<StoreRelease, "out" | "on">,
  today: string,
): string | null | undefined {
  const better = suggested(kept, consoles, steam, today);
  return better === kept ? undefined : better;
}

function suggested(
  kept: string | null,
  consoles: boolean,
  { out, on }: Pick<StoreRelease, "out" | "on">,
  today: string,
): string | null | undefined {
  const keptDay = kept !== null && !onlyYear(kept) ? kept : null;
  if (out) {
    if (!on) return undefined;
    // One without a date may be an old game that came to Steam long after its release.
    if (!kept) return on >= dayAfter(today, -UNSETTLED_DAYS) ? on : undefined;
    // A day apart is the same moment in another part of the world.
    return !keptDay || on < dayAfter(keptDay, -1) ? on : undefined;
  }
  // Its day has come, and Steam doesn't have it: it's late, or only out on a console so far.
  const missed = keptDay !== null && keptDay <= today;
  if (missed && consoles) return undefined;
  if (!on || on < today) {
    if (missed) return null;
    // Still to come, whatever its year: not to be taken for a new release on 1 January.
    const year = kept && !keptDay ? kept.slice(0, 4) : null;
    return year && year >= today.slice(0, 4) ? `${year}-12-31` : undefined;
  }
  if (keptDay && !missed) {
    if (onlyYear(on)) return keptDay.slice(0, 4) === on.slice(0, 4) ? undefined : on;
    if (on >= dayAfter(keptDay, -1) && on <= dayAfter(keptDay, 1)) return undefined;
  }
  return on;
}

async function saveDates(db: DbOrTx, dates: { id: string; on: string | null }[]) {
  if (dates.length === 0) return;
  const values = sql.join(
    dates.map(({ id, on }) => sql`(${id}::uuid, ${on}::date)`),
    sql`, `,
  );
  await db.execute(sql`
    update ${games} set first_released_on = v.released
      from (values ${values}) as v(id, released) where ${games.id} = v.id`);
}

export interface RefreshedReleases {
  /** Games Steam was asked about, and those it knew. */
  asked: number;
  known: number;
  /** Dates that changed. */
  changed: number;
}

/**
 * Asks Steam about every game whose date may still change: those to come, just out or known only
 * by the year, and those someone waits for that have no date or should be out by now (it may be a
 * delay that Wikidata hasn't heard of). Not about those described by hand or by IGDB, which are
 * trusted more.
 */
export async function refreshReleases(
  db: DbOrTx,
  ask: AskSteam,
  { now = new Date(), limit = 10_000 }: { now?: Date; limit?: number } = {},
): Promise<RefreshedReleases> {
  const today = utcDay(now);
  const lastYear = `${Number(today.slice(0, 4)) - 1}-01-01`;
  const rows = await db.execute<Candidate & { app: number }>(sql`
    select * from (
      select ${candidate}, g.popularity from ${games} g
       where (g.first_released_on > ${dayAfter(today, -UNSETTLED_DAYS)}::date
              or (g.first_released_on >= ${lastYear}::date
                  and to_char(g.first_released_on, 'MM-DD') in ('01-01', '12-31'))
              or (coalesce(g.first_released_on, ${today}::date) > ${dayAfter(today, -AWAITED_DAYS)}::date
                  and exists (select 1 from ${libraryEntries} le
                               where le.game_id = g.id and ${waiting})))
         and not exists (select 1 from ${gameExternalIds} e
                          where e.game_id = g.id and e.provider in ('seed', 'igdb'))) c
     where c.app is not null order by c.popularity desc, c.id limit ${limit}`);
  const result: RefreshedReleases = { asked: 0, known: 0, changed: 0 };
  for (let i = 0; i < rows.length; i += 100) {
    const batch = rows.slice(i, i + 100);
    const said = await ask(batch.map(({ app }) => app));
    const dates = batch.flatMap((game) => {
      const steam = said.get(game.app);
      const on = steam && betterDate(game, steam, today);
      return on === undefined ? [] : [{ id: game.id, on }];
    });
    await saveDates(db, dates);
    result.asked += batch.length;
    result.known += said.size;
    result.changed += dates.length;
  }
  return result;
}

/**
 * Tells everyone who had a game on their wishlist or in their queue that it's out, once, and
 * returns how many it told. Those who added it after it came out know already. Where Steam has the
 * game it says when that was; the others count from noon (UTC) of their day, if it's known.
 */
export async function tellReleases(db: DbOrTx, ask: AskSteam, now = new Date()) {
  const today = utcDay(now);
  const recent = dayAfter(today, -NEWS_DAYS);
  const due = await db.execute<Candidate>(sql`
    select ${candidate} from ${games} g
     where g.id in (
       select le.game_id from ${libraryEntries} le join ${games} w on w.id = le.game_id
        where ${waiting}
          and w.first_released_on between ${recent}::date and ${today}::date
          and le.updated_at < w.first_released_on + interval '1 day'
          and not exists (select 1 from ${notifications} n
                           where n.user_id = le.user_id and n.kind = 'release'
                             and n.game_id = le.game_id))`);
  const onSteam = due.flatMap(({ app }) => app ?? []);
  let said: Map<number, StoreRelease> | null = new Map();
  if (onSteam.length > 0) {
    try {
      said = await ask(onSteam);
    } catch (error) {
      said = null;
      console.error("[releases] Steam didn't answer:", error);
    }
  }

  const out: { id: string; at: string }[] = [];
  const dates: { id: string; on: string | null }[] = [];
  for (const game of due) {
    const steam = game.app === null ? undefined : said?.get(game.app);
    if (steam) {
      const on = betterDate(game, steam, today);
      if (on !== undefined) dates.push({ id: game.id, on });
      if (steam.out && steam.at && utcDay(steam.at) >= recent && steam.at <= now)
        out.push({ id: game.id, at: steam.at.toISOString() });
    } else if (game.kept && !onlyYear(game.kept)) {
      // Nobody to ask about it. While Steam doesn't answer, its games wait a day more.
      const noon = new Date(`${game.kept}T12:00:00Z`);
      if (!said && game.app !== null) noon.setUTCDate(noon.getUTCDate() + 1);
      if (noon <= now) out.push({ id: game.id, at: `${game.kept}T00:00:00Z` });
    }
  }
  await saveDates(db, dates);
  if (out.length === 0) return 0;
  const values = sql.join(
    out.map(({ id, at }) => sql`(${id}::uuid, ${at}::timestamptz)`),
    sql`, `,
  );
  const told = await db.execute<{ id: string }>(sql`
    insert into ${notifications} (user_id, kind, game_id)
    select le.user_id, 'release', v.id from (values ${values}) as v(id, at)
      join ${libraryEntries} le on le.game_id = v.id and ${waiting} and le.updated_at < v.at
        on conflict do nothing
    returning id`);
  return told.length;
}

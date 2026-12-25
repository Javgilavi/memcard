import type { DbOrTx } from "@memcard/db";
import {
  gameLinks,
  gameSales,
  games,
  libraryEntries,
  notifications,
  saleAlerts,
  users,
} from "@memcard/db/schema";
import { and, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { type GameSummary, summaryColumns } from "./games.ts";
import { assertWithinLimit } from "./limits.ts";
import { parse } from "./validation.ts";

/**
 * Games on players' wishlists that are cheaper on Steam. Whoever wants to know says in which
 * country they buy, and from then on Steam is asked once a day about the games they wish for, and
 * within the hour about a new wish: `checkSales`. Those on sale show their price on the wishlist and on their page, and the new ones
 * make a notification, one a day however many they are.
 */

/** Where people buy games: what Steam calls a country, by its two letters. */
export const COUNTRIES =
  "AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW".split(
    " ",
  );
const countrySchema = z.string().refine((code) => COUNTRIES.includes(code), "Unknown country");

/** A game's price while it's on sale, the way Steam writes it: "6,24€" instead of "24,99€". */
export interface Sale {
  price: string;
  fullPrice: string;
  /** In percent. Null when Steam doesn't say it: it cost as little not long ago. */
  discount: number | null;
  until: Date | null;
}

/** Asks Steam which of these games, by their app ids, are on sale in a country. */
export type AskSales = (appIds: number[], country: string) => Promise<Map<number, Sale>>;

/** Less than this off is what most games have the week they come out: it shows, but isn't news. */
const NEWS_FROM = 20;

/** More wishes than this and only the latest are looked up. */
const MOST_WISHES = 500;

/** Wishes that go in the same questions, of players who buy in the same country: some seconds. */
const TOGETHER = 1000;

/** What's been found stops counting when it isn't checked again: something is wrong. */
const GOOD_FOR_DAYS = 2;

/** Where a player wants to know about sales, or null. */
export async function getSaleAlerts(db: DbOrTx, userId: string) {
  const [row] = await db
    .select({ country: saleAlerts.country, checkedAt: saleAlerts.checkedAt })
    .from(saleAlerts)
    .where(eq(saleAlerts.userId, userId));
  return row ?? null;
}

/** Turns them on for a country, or changes it. Then it's time to look: `checkSales`. */
export async function setSaleAlerts(db: DbOrTx, userId: string, country: string) {
  await assertWithinLimit(db, userId, "sync");
  const values = { country: parse(countrySchema, country), checkedAt: null };
  await db
    .insert(saleAlerts)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: saleAlerts.userId, set: values });
}

/** Turns them off. What they said is gone with them. */
export async function stopSaleAlerts(db: DbOrTx, userId: string) {
  await db.delete(saleAlerts).where(eq(saleAlerts.userId, userId));
  await db
    .delete(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.kind, "sale")));
}

/**
 * The last time Steam's sales had changed for sure: they do at 10:00 in Seattle, and an hour later
 * all of its servers know.
 */
const lastChange = (now: Date) => sql`(
  (date_trunc('day', ${now.toISOString()}::timestamptz at time zone 'America/Los_Angeles'
     - interval '11 hours') + interval '11 hours') at time zone 'America/Los_Angeles')`;

/**
 * Asks Steam about the wishes of everyone who hasn't been told since its prices last changed or
 * wishes for something else since, or of one player now: `only`, who sees the answer on the page,
 * so it isn't news to them. Returns how many it looked for and how many notifications came of it.
 * Where Steam doesn't answer, or the time is up, it's for the next run.
 */
export async function checkSales(
  db: DbOrTx,
  ask: AskSales,
  { now = new Date(), only, deadline }: { now?: Date; only?: string; deadline?: number } = {},
) {
  const due = await db.execute<{ userId: string; country: string; wishes: number }>(sql`
    select a.user_id as "userId", a.country, wishes.n as wishes
      from ${saleAlerts} a
     cross join lateral (
       select least(count(*), ${MOST_WISHES})::int as n, max(le.updated_at) as latest
         from ${libraryEntries} le
        where le.user_id = a.user_id and le.status = 'wishlist') wishes
     where ${
       only
         ? sql`a.user_id = ${only}`
         : sql`(a.checked_at is null or a.checked_at < ${lastChange(now)}
             or a.checked_at < wishes.latest)`
     }
     order by a.checked_at nulls first, a.user_id`);
  const result = { players: 0, told: 0, left: 0 };
  const groups: { country: string; players: string[]; wishes: number }[] = [];
  for (const { userId, country, wishes } of due) {
    const open = groups.find((g) => g.country === country && g.wishes < TOGETHER);
    if (open) {
      open.players.push(userId);
      open.wishes += wishes;
    } else groups.push({ country, players: [userId], wishes });
  }
  for (const { country, players } of groups) {
    if (deadline !== undefined && Date.now() > deadline) {
      result.left += players.length;
      continue;
    }
    try {
      result.told += await checkTogether(db, ask, { country, players, now, seen: Boolean(only) });
      result.players += players.length;
    } catch (error) {
      if (only) throw error;
      console.error("[sales]", error);
      result.left += players.length;
    }
  }
  // What nobody wishes for any more.
  if (due.length > 0 && !only)
    await db.execute(sql`delete from ${gameSales}
      where checked_at < ${now.toISOString()}::timestamptz - ${GOOD_FOR_DAYS} * interval '1 day'`);
  return result;
}

/** The same for a few players who buy in the same country. Returns how many were told something. */
async function checkTogether(
  db: DbOrTx,
  ask: AskSales,
  { country, players, now, seen }: { country: string; players: string[]; now: Date; seen: boolean },
) {
  const them = sql`any(${sql.param(players)}::text[])`;
  const wished = await db.execute<{ id: string; app: number }>(sql`
    select distinct wished.game_id as id, substring(l.url from '/app/(\\d{1,9})')::int as app
      from unnest(${sql.param(players)}::text[]) as player(id)
     cross join lateral (
       select le.game_id from ${libraryEntries} le
        where le.user_id = player.id and le.status = 'wishlist'
        order by le.updated_at desc limit ${MOST_WISHES}) wished
      join ${gameLinks} l on l.game_id = wished.game_id and l.kind = 'steam'
     where l.url ~ '/app/\\d{1,9}'`);
  const said =
    wished.length > 0
      ? await ask([...new Set(wished.map(({ app }) => app))], country)
      : new Map<number, Sale>();
  const found = wished.flatMap(({ id, app }) => {
    const sale = said.get(app);
    return sale ? [{ gameId: id, country, ...sale, checkedAt: now }] : [];
  });
  if (found.length > 0)
    await db
      .insert(gameSales)
      .values(found)
      .onConflictDoUpdate({
        target: [gameSales.gameId, gameSales.country],
        set: {
          price: sql`excluded.price`,
          fullPrice: sql`excluded.full_price`,
          discount: sql`excluded.discount`,
          until: sql`excluded.until`,
          checkedAt: sql`excluded.checked_at`,
        },
      });
  const over = wished.map(({ id }) => id).filter((id) => !found.some((f) => f.gameId === id));
  if (over.length > 0)
    await db.execute(sql`delete from ${gameSales}
      where country = ${country} and game_id = any(${sql.param(over)}::uuid[])`);

  // What's over isn't news any more, and will be when it's on sale again.
  await db.execute(sql`delete from ${notifications} n
    where n.kind = 'sale' and n.user_id = ${them}
      and not exists (select 1 from ${gameSales} s
                       where s.game_id = n.game_id and s.country = ${country})`);
  const told = await db.execute<{ user_id: string }>(sql`
    insert into ${notifications} (user_id, kind, game_id, read_at)
    select le.user_id, 'sale', s.game_id, ${seen ? now.toISOString() : null}::timestamptz
      from ${libraryEntries} le
      join ${gameSales} s on s.game_id = le.game_id and s.country = ${country}
     where le.user_id = ${them} and le.status = 'wishlist' and s.discount >= ${NEWS_FROM}
        on conflict do nothing
    returning user_id`);
  await db.execute(sql`update ${saleAlerts} set checked_at = ${now.toISOString()}::timestamptz
    where user_id = ${them}`);
  return new Set(told.map(({ user_id }) => user_id)).size;
}

const saleColumns = {
  price: gameSales.price,
  fullPrice: gameSales.fullPrice,
  discount: gameSales.discount,
  until: gameSales.until,
};

/** Still on, as far as we know. */
const stillOn = (now: Date) =>
  and(
    or(isNull(gameSales.until), gt(gameSales.until, now)),
    gt(gameSales.checkedAt, new Date(now.getTime() - GOOD_FOR_DAYS * 24 * 60 * 60 * 1000)),
  );

const theirCountry = eq(gameSales.country, saleAlerts.country);

/** A player's notifications of games on sale that they still wish for. */
const saleNews = (userId: string) => sql`${notifications} n
  join ${saleAlerts} a on a.user_id = n.user_id
  join ${libraryEntries} le
    on le.user_id = n.user_id and le.game_id = n.game_id and le.status = 'wishlist'
  join ${gameSales} s on s.game_id = n.game_id and s.country = a.country
 where n.user_id = ${userId} and n.kind = 'sale'`;

/** Unread ones, since a date if given: how many games, and how many times they were told. */
export const unreadSales = (userId: string, since?: Date) => sql<{ games: number; times: number }>`
  select count(*)::int as games, count(distinct n.created_at)::int as times
    from ${saleNews(userId)} and n.read_at is null
     and ${since ? sql`n.created_at >= ${since.toISOString()}::timestamptz` : sql`true`}`;

/** Games named in one notification; it counts the others. */
const NAMED = 3;

/**
 * The latest sales a player was told about, a notification for all that were found at once: the
 * ones with the most off, and how many there are.
 */
export async function listSaleNews(db: DbOrTx, userId: string, limit: number) {
  const rows = await db.execute<{
    id: string;
    gameId: string;
    createdAt: string;
    read: boolean;
    total: number;
    owner: string;
  }>(sql`
    select id, game_id as "gameId", created_at as "createdAt", read, total,
           (select handle from ${users} where id = ${userId}) as owner
      from (select n.id, n.game_id, n.created_at, n.read_at is not null as read,
                   (count(*) over (partition by n.created_at))::int as total,
                   row_number() over (partition by n.created_at
                     order by s.discount desc nulls last, n.id) as place
              from ${saleNews(userId)}) told
     where place <= ${NAMED}
     order by created_at desc, place limit ${limit * NAMED}`);
  if (rows.length === 0) return [];
  const known = await db
    .select({ ...summaryColumns, sale: saleColumns })
    .from(gameSales)
    .innerJoin(games, eq(games.id, gameSales.gameId))
    .innerJoin(saleAlerts, and(eq(saleAlerts.userId, userId), theirCountry))
    .where(
      inArray(
        gameSales.gameId,
        rows.map(({ gameId }) => gameId),
      ),
    );
  const news: {
    id: string;
    createdAt: Date;
    read: boolean;
    owner: string;
    total: number;
    games: (GameSummary & { sale: Sale })[];
  }[] = [];
  for (const { gameId, createdAt, ...row } of rows) {
    const game = known.find(({ id }) => id === gameId);
    if (!game) continue;
    const at = new Date(createdAt);
    const last = news.at(-1);
    if (last && last.createdAt.getTime() === at.getTime()) last.games.push(game);
    else news.push({ ...row, createdAt: at, games: [game] });
  }
  return news;
}

/** What's on sale of a player's wishlist, where they buy: the most off first. */
export async function listSales(
  db: DbOrTx,
  userId: string,
  now = new Date(),
): Promise<(GameSummary & { sale: Sale })[]> {
  return db
    .select({ ...summaryColumns, sale: saleColumns })
    .from(saleAlerts)
    .innerJoin(
      libraryEntries,
      and(eq(libraryEntries.userId, saleAlerts.userId), eq(libraryEntries.status, "wishlist")),
    )
    .innerJoin(gameSales, and(eq(gameSales.gameId, libraryEntries.gameId), theirCountry))
    .innerJoin(games, eq(games.id, gameSales.gameId))
    .where(and(eq(saleAlerts.userId, userId), stillOn(now)))
    .orderBy(sql`${gameSales.discount} desc nulls last`, desc(games.popularity), games.id);
}

/** What a game costs a player who hears about sales, while it's on one. */
export async function getSale(
  db: DbOrTx,
  userId: string,
  gameId: string,
  now = new Date(),
): Promise<Sale | null> {
  const [sale] = await db
    .select(saleColumns)
    .from(saleAlerts)
    .innerJoin(gameSales, and(eq(gameSales.gameId, gameId), theirCountry))
    .where(and(eq(saleAlerts.userId, userId), stillOn(now)));
  return sale ?? null;
}

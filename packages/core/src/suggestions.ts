import type { DbOrTx } from "@memcard/db";
import {
  follows,
  gameSeries,
  games,
  hiddenSuggestions,
  libraryEntries,
  playSessions,
  playtimeSnapshots,
  profileSlots,
  saves,
  series,
  users,
} from "@memcard/db/schema";
import { and, desc, eq, gte, inArray, or, sql } from "drizzle-orm";
import { listed } from "./browse.ts";
import { toCome } from "./calendar.ts";
import { lastRatings } from "./compare.ts";
import { notFound } from "./errors.ts";
import {
  family,
  type GameSummary,
  getGamesByIds,
  getGamesInOrder,
  isOut,
  presentable,
  summaryColumns,
} from "./games.ts";
import { assertWithinLimit } from "./limits.ts";
import type { GameWithFriends } from "./people.ts";
import { playedGames } from "./played.ts";
import { notBlocked, type SafetyOptions } from "./safety.ts";
import {
  type Alike,
  type AlikeOption,
  compareWith,
  getLikeness,
  listGamesToCome,
  readyToCompare,
} from "./similar.ts";

/**
 * Games picked for one player: those most like the ones they rated highest, pinned, finished or
 * played most, and those the people they follow loved. Never one they already have, another edition
 * of it, or one they said isn't for them.
 */

/** A game of theirs that's a reason to suggest others like it. */
export interface Reason {
  id: string;
  slug: string;
  title: string;
  /** How much they like it: 1 for a favourite. Below 0 for one they didn't like. */
  weight: number;
  why: "loved" | "liked" | "played" | "wanted";
}

/** A game that says something about a player's taste. */
export type TasteGame = Reason | (Omit<Reason, "why"> & { why: "disliked" });

/** From 3 blocks up, a game was liked. */
const LIKED_FROM = 6;

/** How many games a player's taste is read from. */
const LIKED = 12;
const DISLIKED = 4;

/** The day a list is for (YYYY-MM-DD): it changes a little from one to the next. */
interface DayOption {
  day?: string;
}

/**
 * The games that say most about a player's taste, best liked first: pinned or rated high, finished,
 * played for hours, or on the way to be played. A rating says more than anything they did, and of
 * equals the latest go first. The ones they disliked come last, so what's like them counts less.
 */
export async function listTaste(
  db: DbOrTx,
  userId: string,
  { day = "" }: DayOption = {},
): Promise<TasteGame[]> {
  const rows = await db.execute<Record<string, unknown> & TasteGame>(sql`
    with rated as (
      select distinct on (game_id) game_id, rating, created_at from ${saves}
       where user_id = ${userId} and rating is not null
       order by game_id, created_at desc
    ),
    played as (
      select game_id, sum(minutes) as minutes from (
        select game_id, minutes_total as minutes from ${playtimeSnapshots}
         where user_id = ${userId}
        union all
        select s.game_id, ps.minutes from ${playSessions} ps join ${saves} s on s.id = ps.save_id
         where s.user_id = ${userId} and ps.source <> 'steam'
      ) time group by game_id
    ),
    theirs as (
      select game_id from ${libraryEntries} where user_id = ${userId}
      union select game_id from ${saves} where user_id = ${userId}
      union select game_id from ${profileSlots} where user_id = ${userId}
    ),
    signals as (
      select t.game_id, le.status, r.rating, coalesce(p.minutes, 0) as minutes,
             slot.game_id is not null as pinned, greatest(le.updated_at, r.created_at) as at
        from theirs t
        left join ${libraryEntries} le on le.user_id = ${userId} and le.game_id = t.game_id
        left join rated r on r.game_id = t.game_id
        left join played p on p.game_id = t.game_id
        left join ${profileSlots} slot on slot.user_id = ${userId} and slot.game_id = t.game_id
    ),
    weighed as (
      select game_id, at,
        (case
          when pinned then 1
          when rating is not null then (rating - 5.5) / 4.5
          when status = 'dropped' then -0.4
          when minutes >= 3000 then 0.7
          when minutes >= 600 then 0.5
          when status in ('finished', 'playing') then 0.4
          when status in ('queued', 'wishlist') then 0.3
          else 0 end)::float8 as weight,
        case
          when pinned or rating >= 8 then 'loved'
          when rating >= 6 then 'liked'
          when rating is not null or status = 'dropped' then 'disliked'
          when minutes < 600 and status in ('queued', 'wishlist') then 'wanted'
          else 'played' end as why
        from signals
    ),
    placed as (
      -- A little chance that changes every day, so a long diary doesn't always say the same.
      select *, row_number() over (
          partition by weight > 0
          order by abs(weight) + abs(hashtext(${day} || game_id::text)::bigint) % 100 / 500.0 desc,
                   at desc nulls last, game_id
        ) as place
        from weighed where weight <> 0
    )
    select g.id, g.slug, g.title, p.weight, p.why
      from placed p join ${games} g on g.id = p.game_id
     where p.place <= case when p.weight > 0 then ${LIKED}::int else ${DISLIKED}::int end
     order by p.weight desc, p.at desc nulls last, g.id`);
  return rows.map((row) => ({ ...row, weight: Number(row.weight) }));
}

/** Between 0 and 1, always the same for the same text (FNV-1a). */
function chance(text: string) {
  let hash = 0x811c9dc5;
  for (const c of text) hash = Math.imul(hash ^ (c.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  return hash / 2 ** 32;
}

/** Less alike than this and the reason would sound made up. */
const ALIKE_ENOUGH = 0.35;

interface Ranked {
  id: string;
  match: number;
  because: Reason;
}

/**
 * Puts together the games similar to each one of a player's taste (`similar`, by its id), best
 * match first. One game they love is a better reason than several they liked a bit, so the best
 * one counts in full and the others a third. Being like games they disliked counts against it.
 */
function rank(taste: TasteGame[], similar: Map<string, Alike[]>, day: string) {
  const found = new Map<string, { reasons: Ranked[]; against: number }>();
  for (const because of taste) {
    for (const { id, match } of similar.get(because.id) ?? []) {
      if (match < ALIKE_ENOUGH) continue;
      const game = found.get(id) ?? { reasons: [], against: 0 };
      if (because.why === "disliked") game.against -= because.weight * match;
      else game.reasons.push({ id, match: because.weight * match, because });
      found.set(id, game);
    }
  }
  return [...found.values()]
    .flatMap(({ reasons, against }): Ranked[] => {
      const [best, ...others] = reasons.sort((a, b) => b.match - a.match);
      if (!best) return [];
      const more = others.reduce((sum, other) => sum + other.match, 0) / 3;
      const today = 0.9 + 0.2 * chance(day + best.id);
      const match = (best.match + more - against) * today;
      return match > 0 ? [{ ...best, match }] : [];
    })
    .sort((a, b) => b.match - a.match || a.id.localeCompare(b.id));
}

type SuggestOptions = DayOption & SafetyOptions & AlikeOption;

/** They put it on their wishlist less than an hour ago. */
const justWished = (userId: string) => sql`${games.id} in (
  select game_id from ${libraryEntries}
   where user_id = ${userId} and status = 'wishlist' and updated_at > now() - interval '1 hour')`;

/** Every game that could be suggested to a player, best match first. */
async function rankFor(
  db: DbOrTx,
  userId: string,
  { day = "", findAlike, safety, keepWished }: SuggestOptions & { keepWished?: boolean },
) {
  const taste = await listTaste(db, userId, { day });
  if (taste.every((game) => game.why === "disliked")) return [];
  const [find, likeness] = await Promise.all([
    findAlike ?? readyToCompare(db),
    getLikeness(
      db,
      taste.map((game) => game.id),
    ),
  ]);
  const similar = new Map(likeness.map((game) => [game.id, find(game)]));
  const ranked = rank(taste, similar, day);
  if (ranked.length === 0) return [];
  const ids = ranked.map((game) => game.id);
  const rows = await db
    .select({ id: games.id, family: sql<string>`${family}` })
    .from(games)
    .where(
      and(
        inArray(games.id, ids),
        or(isNewTo(userId, { safety }), keepWished ? justWished(userId) : undefined),
      ),
    );
  const families = new Map(rows.map((row) => [row.id, row.family]));
  const seen = new Set<string>();
  // The best edition of each game.
  return ranked.filter(({ id }) => {
    const itsFamily = families.get(id);
    if (!itsFamily || seen.has(itsFamily)) return false;
    seen.add(itsFamily);
    return true;
  });
}

/** A game to suggest, and the game of theirs it's most like. */
export interface Suggestion {
  game: GameSummary;
  because: Reason;
}

/** The best few games for a player, best match first, without one game being the reason for most. */
export async function suggestGames(
  db: DbOrTx,
  userId: string,
  { limit = 12, ...options }: { limit?: number; keepWished?: boolean } & SuggestOptions = {},
): Promise<Suggestion[]> {
  const ranked = await rankFor(db, userId, options);
  const reasons = new Set(ranked.map((game) => game.because.id)).size;
  const each = Math.ceil((1.5 * limit) / Math.max(reasons, 1));
  const used = new Map<string, number>();
  const first: Ranked[] = [];
  const spare: Ranked[] = [];
  for (const game of ranked) {
    const n = used.get(game.because.id) ?? 0;
    used.set(game.because.id, n + 1);
    (n < each ? first : spare).push(game);
  }
  const chosen = [...first, ...spare].slice(0, limit);
  const because = new Map(chosen.map((game) => [game.id, game.because]));
  return (
    await getGamesInOrder(
      db,
      chosen.map((game) => game.id),
    )
  ).map((game) => ({ game, because: because.get(game.id) as Reason }));
}

/** The series a player plays, and how much they like them: not those they rated low or gave up on. */
const likedSeries = (userId: string) => sql`(
  select gs.series_id, count(*)::int as played, avg(last.rating) as rating
    from ${playedGames(userId)} mine
    join ${gameSeries} gs on gs.game_id = mine.game_id
    left join ${lastRatings([userId])} last on last.game_id = mine.game_id
    left join ${libraryEntries} le on le.user_id = ${userId} and le.game_id = mine.game_id
   where le.status is distinct from 'dropped'
   group by 1
  having coalesce(avg(last.rating), ${LIKED_FROM}) >= ${LIKED_FROM})`;

/** The next game of a series the player plays. */
export interface NextInSeries {
  game: GameSummary;
  series: { slug: string; name: string };
}

/** The games to come in the series a player plays, the ones they like best first. */
async function listNextInSeries(
  db: DbOrTx,
  userId: string,
  today: string,
  { limit, safety }: { limit: number } & SafetyOptions,
): Promise<NextInSeries[]> {
  const rows = await db.execute<{ id: string; slug: string; name: string }>(sql`
    with next as (
      -- A game in two of their series goes by the one they've played more of.
      select distinct on (${games.id}) ${games.id} as id, ${games.popularity} as popularity,
             s.slug, s.name, liked.played, liked.rating
        from ${likedSeries(userId)} liked
        join ${gameSeries} gs on gs.series_id = liked.series_id
        join ${games} on ${games.id} = gs.game_id
        join ${series} s on s.id = gs.series_id
       where ${and(toCome(today), or(isNewTo(userId, { safety }), justWished(userId)))}
       order by ${games.id}, liked.played desc, s.name)
    select id, slug, name from next
     order by rating desc nulls last, played desc, popularity desc, id
     limit ${limit}`);
  const of = new Map(rows.map(({ id, slug, name }) => [id, { slug, name }]));
  return (await getGamesInOrder(db, [...of.keys()])).flatMap((game) => {
    const its = of.get(game.id);
    return its ? [{ game, series: its }] : [];
  });
}

/** A game of a series the player plays that they don't have, and how far they've got with it. */
export interface LeftInSeries {
  game: GameSummary;
  /** How many of its games are out, and how many of those they've played. */
  series: { slug: string; name: string; played: number; games: number };
}

/** Only from so many of a player's series: hundreds take a while, and a row shows a few. */
const SERIES_LOOKED_AT = 40;

/**
 * The best-known game a player is missing of each series they play, the series they like best
 * first. Of two in which that's the same game, only the smaller: Super Mario's, not Mario's too.
 */
export async function listLeftInSeries(
  db: DbOrTx,
  userId: string,
  { limit = 12, safety }: { limit?: number } & SafetyOptions = {},
): Promise<LeftInSeries[]> {
  const rows = await db.execute<{ id: string } & LeftInSeries["series"]>(sql`
    with liked as (
      select * from ${likedSeries(userId)} l
       order by rating desc nulls last, played desc, series_id
       limit ${SERIES_LOOKED_AT}),
    mine as materialized (select game_id from ${playedGames(userId)} p),
    its as (
      select liked.series_id, liked.rating, ${games.id} as id, ${games.popularity} as popularity,
             mine.game_id is not null as played,
             ${and(presentable, isNewTo(userId, { safety }))} as missing
        from liked
        join ${gameSeries} gs on gs.series_id = liked.series_id
        join ${games} on ${games.id} = gs.game_id
        left join mine on mine.game_id = gs.game_id
       where ${and(listed, isOut)}),
    counted as (
      select its.rating, s.slug, s.name, count(*)::int as games,
             (count(*) filter (where its.played))::int as played,
             (array_agg(its.id order by its.popularity desc, its.id) filter (where its.missing))[1] as id
        from its join ${series} s on s.id = its.series_id
       group by s.id, its.rating),
    once as (select distinct on (id) * from counted order by id, games, name)
    select id, slug, name, games, played from once
     where id is not null and played > 0
     order by rating desc nulls last, played desc, name
     limit ${limit}`);
  const of = new Map(rows.map(({ id, ...its }) => [id, its]));
  return (await getGamesInOrder(db, [...of.keys()])).flatMap((game) => {
    const its = of.get(game.id);
    return its ? [{ game, series: its }] : [];
  });
}

/**
 * Games to come for a player: the next ones of the series they play, at most half of them, and
 * those most like the games they love, best match first. One they've just put on their wishlist
 * stays for an hour: it shouldn't vanish under their finger.
 */
export async function suggestToCome(
  db: DbOrTx,
  userId: string,
  today: string,
  { limit = 12, ...options }: { limit?: number } & SafetyOptions = {},
): Promise<(NextInSeries | Suggestion)[]> {
  const [next, alike] = await Promise.all([
    listNextInSeries(db, userId, today, { limit: Math.ceil(limit / 2), ...options }),
    suggestGames(db, userId, {
      ...options,
      limit: limit * 2,
      day: today,
      findAlike: listGamesToCome(db, today).then(compareWith),
      keepWished: true,
    }),
  ]);
  const already = new Set(next.map(({ game }) => game.id));
  return [...next, ...alike.filter(({ game }) => !already.has(game.id))].slice(0, limit);
}

/** Games suggested for the same reason. */
export interface SuggestionRow {
  because: Reason;
  games: GameSummary[];
}

/** Suggestions in rows, one for each game of theirs that's the reason, the best liked first. */
export async function suggestInRows(
  db: DbOrTx,
  userId: string,
  { rows = 8, each = 6, ...options }: { rows?: number; each?: number } & SuggestOptions = {},
): Promise<SuggestionRow[]> {
  const byReason = new Map<string, { because: Reason; ids: string[] }>();
  for (const { id, because } of await rankFor(db, userId, options)) {
    const row = byReason.get(because.id) ?? { because, ids: [] };
    if (row.ids.length < each) row.ids.push(id);
    byReason.set(because.id, row);
  }
  const chosen = [...byReason.values()]
    // One or two games don't make a row.
    .filter((row) => row.ids.length > 2)
    .sort((a, b) => b.because.weight - a.because.weight)
    .slice(0, rows);
  const cards = new Map(
    (
      await getGamesByIds(
        db,
        chosen.flatMap((row) => row.ids),
      )
    ).map((game) => [game.id, game]),
  );
  return chosen.map(({ because, ids }) => ({
    because,
    games: ids.flatMap((id) => cards.get(id) ?? []),
  }));
}

/** The game isn't in the player's library or diary, in any edition, and they didn't say it's not for them. */
export const isNewTo = (userId: string, { safety }: SafetyOptions) => sql`
  ${family} not in (
    select coalesce(own.parent_game_id, own.id) from games own where own.id in (
      select game_id from ${libraryEntries} where user_id = ${userId}
      union all select game_id from ${saves} where user_id = ${userId}
      ${safety === false ? sql`` : sql`union all select game_id from ${hiddenSuggestions} where user_id = ${userId}`}))`;

/** From 4 blocks up, a game was loved. */
export const LOVED = 8;

/**
 * Games the people a player follows rated 4 blocks or more and the player doesn't have, most loved
 * first, each with who loved it, highest rating first.
 */
export async function gamesFriendsLove(
  db: DbOrTx,
  userId: string,
  { limit = 12, safety }: { limit?: number } & SafetyOptions = {},
): Promise<GameWithFriends[]> {
  const loved = and(eq(saves.userId, users.id), gte(saves.rating, LOVED));
  const theirs = and(eq(follows.followerId, userId), notBlocked(userId, users.id, { safety }));
  const found = await db
    .select({ gameId: games.id })
    .from(follows)
    .innerJoin(users, eq(users.id, follows.followedId))
    .innerJoin(saves, loved)
    .innerJoin(games, eq(games.id, saves.gameId))
    .where(and(theirs, listed, presentable, isNewTo(userId, { safety })))
    .groupBy(games.id)
    .orderBy(
      desc(sql`count(distinct ${users.id})`),
      desc(sql`avg(${saves.rating})`),
      desc(games.popularity),
      games.id,
    )
    .limit(limit);
  if (found.length === 0) return [];
  const rows = await db
    .select({
      game: summaryColumns,
      id: users.id,
      handle: users.handle,
      name: users.name,
      image: users.image,
    })
    .from(follows)
    .innerJoin(users, eq(users.id, follows.followedId))
    .innerJoin(saves, loved)
    .innerJoin(games, eq(games.id, saves.gameId))
    .where(
      and(
        theirs,
        inArray(
          games.id,
          found.map((g) => g.gameId),
        ),
      ),
    )
    .orderBy(desc(saves.rating), users.handle);
  const byGame = new Map<string, GameWithFriends>();
  for (const { game, ...friend } of rows) {
    const entry = byGame.get(game.id) ?? { game, friends: [] };
    // Once each, however many times they played it.
    if (!entry.friends.some((f) => f.id === friend.id)) entry.friends.push(friend);
    byGame.set(game.id, entry);
  }
  return found.flatMap(({ gameId }) => byGame.get(gameId) ?? []);
}

/** "Not for me": the game isn't suggested to the player again. */
export async function hideSuggestion(db: DbOrTx, userId: string, gameId: string) {
  await assertWithinLimit(db, userId, "status");
  const [game] = await db.select({ id: games.id }).from(games).where(eq(games.id, gameId));
  if (!game) throw notFound("Game");
  await db.insert(hiddenSuggestions).values({ userId, gameId }).onConflictDoNothing();
}

/** Takes "Not for me" back. */
export async function showSuggestionAgain(db: DbOrTx, userId: string, gameId: string) {
  await db
    .delete(hiddenSuggestions)
    .where(and(eq(hiddenSuggestions.userId, userId), eq(hiddenSuggestions.gameId, gameId)));
}

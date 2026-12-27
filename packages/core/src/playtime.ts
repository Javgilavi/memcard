import type { DbOrTx } from "@memcard/db";
import {
  connectedAccounts,
  games,
  libraryEntries,
  playSessions,
  playtimeSnapshots,
  saves,
} from "@memcard/db/schema";
import { and, count, desc, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { CoreError } from "./errors.ts";
import { outerGameId } from "./games.ts";
import { recomputeGameStats, recomputeGameStatsFor } from "./stats.ts";
import { takeBackSteamNews } from "./steam-friends.ts";
import { getSteamSignIn, stopSteamSignIn } from "./steam-sign-in.ts";

export type AccountProvider = "steam" | "riot";
type ImportSource = "steam" | "riot";

// ---------------------------------------------------------------------------
// Connected accounts
// ---------------------------------------------------------------------------

export async function listConnectedAccounts(db: DbOrTx, userId: string) {
  return db
    .select({
      provider: connectedAccounts.provider,
      externalId: connectedAccounts.externalId,
      displayName: connectedAccounts.displayName,
      avatarUrl: connectedAccounts.avatarUrl,
      region: connectedAccounts.region,
      hasApiKey: sql<boolean>`${connectedAccounts.encryptedApiKey} is not null`,
      status: connectedAccounts.status,
      lastError: connectedAccounts.lastError,
      lastSyncedAt: connectedAccounts.lastSyncedAt,
      timeZone: connectedAccounts.timeZone,
      /** Their friends there who look for theirs can find them here (steam-friends.ts). */
      findable: sql<boolean>`${connectedAccounts.findableSince} is not null`,
      /** Their wishlist there is brought to theirs here (steam-wishlist.ts). */
      wishlist: sql<boolean>`${connectedAccounts.wishlistUntil} is not null`,
    })
    .from(connectedAccounts)
    .where(eq(connectedAccounts.userId, userId));
}

export type ConnectedAccountView = Awaited<ReturnType<typeof listConnectedAccounts>>[number];

/**
 * Links an external account to a user. One account of each kind per user, and
 * an external account can only belong to one user.
 */
export async function connectAccount(
  db: DbOrTx,
  userId: string,
  input: {
    provider: AccountProvider;
    externalId: string;
    displayName: string;
    avatarUrl?: string | null;
    region?: string | null;
    /** The browser's, when it's known. */
    timeZone?: string | null;
  },
) {
  const [owner] = await db
    .select({ userId: connectedAccounts.userId })
    .from(connectedAccounts)
    .where(
      and(
        eq(connectedAccounts.provider, input.provider),
        eq(connectedAccounts.externalId, input.externalId),
      ),
    );
  if (owner && owner.userId !== userId) {
    throw new CoreError("conflict", "That account is already connected to another memcard profile");
  }
  const values = {
    userId,
    provider: input.provider,
    externalId: input.externalId,
    displayName: input.displayName,
    avatarUrl: input.avatarUrl ?? null,
    region: input.region ?? null,
    status: "ok" as const,
    lastError: null,
  };
  return db.transaction(async (tx) => {
    const mine = and(
      eq(connectedAccounts.userId, userId),
      eq(connectedAccounts.provider, input.provider),
    );
    const [current] = await tx
      .select({ externalId: connectedAccounts.externalId })
      .from(connectedAccounts)
      .where(mine)
      .for("update");
    // Another account in its place: the old one's key can't read it, and comparing its hours
    // with the old one's would invent sessions.
    const replaced = current !== undefined && current.externalId !== input.externalId;
    if (replaced && input.provider === "steam" && (await getSteamSignIn(tx, userId)) !== "off")
      throw new CoreError("forbidden", "That isn't the Steam account you sign in with");
    if (replaced) {
      await tx
        .delete(playtimeSnapshots)
        .where(
          and(eq(playtimeSnapshots.userId, userId), eq(playtimeSnapshots.provider, input.provider)),
        );
      if (input.provider === "steam") await takeBackSteamNews(tx, userId);
    }
    // The other account's time zone is this one's too: the first sync already needs it.
    const [other] = await tx
      .select({ timeZone: connectedAccounts.timeZone })
      .from(connectedAccounts)
      .where(and(eq(connectedAccounts.userId, userId), isNotNull(connectedAccounts.timeZone)))
      .limit(1);
    const given = input.timeZone && isTimeZone(input.timeZone) ? input.timeZone : undefined;
    const timeZone = given ?? other?.timeZone ?? undefined;
    const [row] = await tx
      .insert(connectedAccounts)
      .values({ ...values, timeZone })
      .onConflictDoUpdate({
        target: [connectedAccounts.userId, connectedAccounts.provider],
        set: replaced
          ? {
              ...values,
              encryptedApiKey: null,
              lastSyncedAt: null,
              playtimeSyncedAt: null,
              // Another account has other friends, and another wishlist.
              findableSince: null,
              wishlistUntil: null,
            }
          : { ...values, ...(given ? { timeZone: given } : {}) },
      })
      .returning();
    return row;
  });
}

/**
 * Removes the connection and its snapshots. Saves and sessions already imported stay, unless
 * the player also wants those gone (`removeImported`). Steam stops signing them in too, so it's
 * refused while that's their only way in.
 */
export async function disconnectAccount(
  db: DbOrTx,
  userId: string,
  provider: AccountProvider,
  { removeImported = false }: { removeImported?: boolean } = {},
) {
  await db.transaction(async (tx) => {
    // First, like a sync does: one that's writing finishes, and one that comes later finds nothing.
    await tx
      .select({ id: connectedAccounts.id })
      .from(connectedAccounts)
      .where(and(eq(connectedAccounts.userId, userId), eq(connectedAccounts.provider, provider)))
      .for("update");
    if (provider === "steam") await stopSteamSignIn(tx, userId);
    if (removeImported) await deleteImported(tx, userId, provider);
    await tx
      .delete(connectedAccounts)
      .where(and(eq(connectedAccounts.userId, userId), eq(connectedAccounts.provider, provider)));
    await tx
      .delete(playtimeSnapshots)
      .where(and(eq(playtimeSnapshots.userId, userId), eq(playtimeSnapshots.provider, provider)));
    if (provider === "steam") await takeBackSteamNews(tx, userId);
  });
}

/**
 * Deletes what an account brought in: its sessions (but those with the player's own note), the
 * wishlist, and the saves its syncs made that hold nothing else: no rating, review, dates or
 * platform the player gave, no session typed by hand. The status a sync gave those games goes too,
 * not one that was there before.
 */
async function deleteImported(tx: DbOrTx, userId: string, provider: AccountProvider) {
  // Riot's notes are the day's results, written by the sync.
  const imported = sql`ps.source = ${provider} and (ps.source = 'riot' or ps.note = '')`;
  const bare = await tx
    .select({ id: saves.id, gameId: saves.gameId })
    .from(saves)
    .where(
      and(
        eq(saves.userId, userId),
        eq(saves.syncedFrom, provider),
        isNull(saves.rating),
        isNull(saves.finishedOn),
        isNull(saves.platformId),
        // A sync starts a save on the day of its first session.
        or(
          isNull(saves.startedOn),
          sql`exists (select 1 from play_sessions ps where ps.save_id = ${saves}.id
                and ps.source = ${provider} and ps.played_on = ${saves.startedOn})`,
        ),
        sql`not exists (select 1 from reviews r where r.save_id = ${saves}.id)`,
        sql`not exists (select 1 from play_sessions ps
              where ps.save_id = ${saves}.id and not (${imported}))`,
      ),
    );
  const touched = await tx.execute<{ game_id: string }>(sql`
    delete from play_sessions ps using saves s
     where s.id = ps.save_id and s.user_id = ${userId} and ${imported}
    returning s.game_id`);
  for (let i = 0; i < bare.length; i += 500) {
    const some = inArray(
      saves.id,
      bare.slice(i, i + 500).map((s) => s.id),
    );
    // The status first, while its save says when the sync gave it.
    await tx.execute(sql`
      delete from ${libraryEntries} using ${saves}
       where ${some} and ${libraryEntries.userId} = ${saves.userId}
         and ${libraryEntries.gameId} = ${saves.gameId}
         and ${libraryEntries.status} in ('playing', 'paused')
         and (${libraryEntries.createdAt} >= ${saves.createdAt}
              or ${libraryEntries.syncedFrom} = ${provider})
         and not exists (select 1 from saves other where other.user_id = ${saves.userId}
                            and other.game_id = ${saves.gameId} and other.id <> ${saves.id})`);
    await tx.delete(saves).where(some);
  }
  // What they wished for there, unless they've chosen a status for it here or logged it since.
  await tx.delete(libraryEntries).where(
    and(
      eq(libraryEntries.userId, userId),
      sql`${libraryEntries.syncedFrom} = ${provider}`,
      inArray(libraryEntries.status, ["wishlist", "queued"]),
      sql`not exists (select 1 from ${saves} s
            where s.user_id = ${userId} and s.game_id = ${libraryEntries.gameId})`,
    ),
  );
  await recomputeGameStatsFor(tx, [
    ...new Set([...bare.map((s) => s.gameId), ...touched.map((t) => t.game_id)]),
  ]);
}

/** Remembers the player's time zone for their connected accounts. Unknown names are ignored. */
export async function setAccountTimeZone(db: DbOrTx, userId: string, timeZone: string) {
  if (!isTimeZone(timeZone)) return false;
  await db
    .update(connectedAccounts)
    .set({
      timeZone,
      // League days read before we knew it were UTC days: read them again.
      playtimeSyncedAt: sql`case when ${connectedAccounts.provider} = 'riot'
        and ${connectedAccounts.timeZone} is null then null else ${connectedAccounts.playtimeSyncedAt} end`,
    })
    .where(eq(connectedAccounts.userId, userId));
  return true;
}

const MINUTE = 60_000;

/** How long before a visit refreshes an account again: Steam is cheap to ask, Riot isn't. */
const STALE_MINUTES: Record<AccountProvider, number> = { steam: 15, riot: 6 * 60 };

/**
 * The accounts due for a sync, marked as synced now so that two visits (or a visit and the
 * scheduled run) don't both do it. One with a problem waits six hours: the player has to fix it.
 */
export async function claimStaleAccounts(
  db: DbOrTx,
  options: { userId?: string; limit?: number; now?: Date } = {},
): Promise<{ userId: string; provider: AccountProvider }[]> {
  const now = options.now ?? new Date();
  const ids = db
    .select({ id: connectedAccounts.id })
    .from(connectedAccounts)
    .where(
      and(options.userId ? eq(connectedAccounts.userId, options.userId) : undefined, isDue(now)),
    )
    .orderBy(sql`${connectedAccounts.lastSyncedAt} asc nulls first`)
    .limit(options.limit ?? 10)
    .for("update", { skipLocked: true });
  return db
    .update(connectedAccounts)
    .set({ lastSyncedAt: now })
    .where(inArray(connectedAccounts.id, ids))
    .returning({ userId: connectedAccounts.userId, provider: connectedAccounts.provider });
}

/** How many accounts are due for a sync. */
export async function countStaleAccounts(db: DbOrTx, now = new Date()) {
  const [row] = await db.select({ due: count() }).from(connectedAccounts).where(isDue(now));
  return row?.due ?? 0;
}

function isDue(now: Date) {
  const before = (minutes: number) => new Date(now.getTime() - minutes * MINUTE);
  return or(
    // Never synced: connecting starts the first one itself, so only if that didn't get anywhere.
    and(isNull(connectedAccounts.lastSyncedAt), lt(connectedAccounts.createdAt, before(5))),
    and(
      eq(connectedAccounts.provider, "steam"),
      eq(connectedAccounts.status, "ok"),
      lt(connectedAccounts.lastSyncedAt, before(STALE_MINUTES.steam)),
    ),
    lt(connectedAccounts.lastSyncedAt, before(STALE_MINUTES.riot)),
  );
}

export async function setAccountApiKey(
  db: DbOrTx,
  userId: string,
  provider: AccountProvider,
  encrypted: string | null,
) {
  await db
    .update(connectedAccounts)
    .set({ encryptedApiKey: encrypted })
    .where(and(eq(connectedAccounts.userId, userId), eq(connectedAccounts.provider, provider)));
}

export async function recordSyncResult(
  db: DbOrTx,
  userId: string,
  provider: AccountProvider,
  result: { status: "ok" | "private" | "error"; error?: string | null },
) {
  await db
    .update(connectedAccounts)
    .set({ status: result.status, lastError: result.error ?? null, lastSyncedAt: new Date() })
    .where(and(eq(connectedAccounts.userId, userId), eq(connectedAccounts.provider, provider)));
}

// ---------------------------------------------------------------------------
// Turning imported playtime into the diary
// ---------------------------------------------------------------------------

const MAX_SESSION_MINUTES = 1440;
/** Statuses that playing again should move to "playing". The user's own finished/dropped stay. */
const RESUMABLE = new Set(["queued", "wishlist", "paused"] as const);

/** Read again within this time, we know when the play happened well enough to give it hours. */
const PRECISE_WINDOW_MINUTES = 180;
/** More new play than fits since the last reading (by more than this) was partly offline, before it. */
const SPARE_MINUTES = 30;
/** Play that starts within this long of the last session's end carries that session on. */
const SAME_SESSION_MINUTES = 45;

/** Whether it's a time zone by name, like "Europe/Madrid". */
export function isTimeZone(name: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return name.length <= 64;
  } catch {
    return false;
  }
}

/** The calendar day it was then for the player (UTC when we don't know their time zone). */
export function isoDay(date: Date, timeZone?: string | null) {
  if (!timeZone || !isTimeZone(timeZone)) return date.toISOString().slice(0, 10);
  // Swedish dates are written 2026-12-22.
  return new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short" }).format(date);
}

function dayBefore(day: string) {
  return new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
}

/**
 * The save play goes into: the newest playthrough in progress, else the user's latest save of the
 * game. Without one, a new save starts on that day.
 */
async function ensureSave(
  tx: DbOrTx,
  userId: string,
  gameId: string,
  startedOn: string,
  syncedFrom: ImportSource,
) {
  const [existing] = await tx
    .select({ id: saves.id })
    .from(saves)
    .where(and(eq(saves.userId, userId), eq(saves.gameId, gameId)))
    .orderBy(sql`${saves.finishedOn} is not null`, desc(saves.createdAt))
    .limit(1);
  if (existing) return existing.id;
  const [created] = await tx
    .insert(saves)
    .values({ userId, gameId, startedOn, syncedFrom })
    .returning({ id: saves.id });
  if (!created) throw new Error("Save insert returned no row");
  return created.id;
}

/** Sets a status only where the user hasn't chosen one, or resumes a paused/queued game. */
async function nudgeStatus(
  tx: DbOrTx,
  userId: string,
  gameId: string,
  status: "playing" | "paused",
) {
  const [current] = await tx
    .select({ status: libraryEntries.status })
    .from(libraryEntries)
    .where(and(eq(libraryEntries.userId, userId), eq(libraryEntries.gameId, gameId)));
  if (current && !(status === "playing" && (RESUMABLE as Set<string>).has(current.status))) return;
  await tx
    .insert(libraryEntries)
    .values({ userId, gameId, status })
    .onConflictDoUpdate({
      target: [libraryEntries.userId, libraryEntries.gameId],
      set: { status, updatedAt: new Date() },
    });
}

/**
 * Writes one imported day into a save's sessions. `add` accumulates (Steam
 * reports deltas); `set` replaces (Riot reports the whole day each time);
 * `raise` replaces only a shorter one (a day that was read in part).
 */
async function upsertDailySession(
  tx: DbOrTx,
  saveId: string,
  input: {
    source: ImportSource;
    day: string;
    minutes: number;
    note: string;
    mode: "add" | "set" | "raise";
    startedAt?: Date;
    endedAt?: Date;
  },
) {
  const externalKey = `${input.source}:${input.day}`;
  const minutes = Math.max(1, Math.min(MAX_SESSION_MINUTES, Math.round(input.minutes)));
  await tx
    .insert(playSessions)
    .values({
      saveId,
      playedOn: input.day,
      minutes,
      note: input.note,
      source: input.source,
      externalKey,
      startedAt: input.startedAt,
      endedAt: input.endedAt,
    })
    .onConflictDoUpdate({
      target: [playSessions.saveId, playSessions.externalKey],
      set:
        input.mode === "add"
          ? {
              minutes: sql`least(${MAX_SESSION_MINUTES}, coalesce(${playSessions.minutes}, 0) + ${minutes})`,
            }
          : { minutes, note: input.note, startedAt: input.startedAt, endedAt: input.endedAt },
      ...(input.mode === "raise"
        ? { setWhere: sql`coalesce(${playSessions.minutes}, 0) < ${minutes}` }
        : {}),
    });
}

export interface PlaytimeEntry {
  /** Our game, or null when it isn't in the catalogue (yet): then only its total is kept. */
  gameId: string | null;
  externalGameId: string;
  minutesTotal: number;
  /** Minutes in the last two weeks, as Steam counts them. */
  recentMinutes?: number;
  /** Steam only tells the account's own key; with the site's key it's null. */
  lastPlayedAt: Date | null;
}

interface PlayWindow {
  /** The previous reading (null: never read). */
  since: Date | null;
  now: Date;
  timeZone: string | null;
}

/**
 * When `minutes` of new play happened. Steam only gives totals, so it's worked out from the gap
 * between two readings: a short one gives hours, a long one just the day (the one Steam names,
 * or the middle of the gap).
 */
function placePlay(
  minutes: number,
  lastPlayedAt: Date | null,
  { since, now, timeZone }: PlayWindow,
) {
  const gap = since ? (now.getTime() - since.getTime()) / MINUTE : Number.POSITIVE_INFINITY;
  // Played before the last reading and only reported now (offline, on another computer).
  const late =
    lastPlayedAt !== null &&
    since !== null &&
    since.getTime() - lastPlayedAt.getTime() > 6 * 60 * MINUTE;
  if (gap <= PRECISE_WINDOW_MINUTES && minutes <= gap + SPARE_MINUTES && !late) {
    const ended =
      lastPlayedAt && since && lastPlayedAt > since && lastPlayedAt <= now ? lastPlayedAt : now;
    const started = new Date(ended.getTime() - minutes * MINUTE);
    return { day: isoDay(started, timeZone), started, ended };
  }
  const middle = new Date(now.getTime() - (Math.min(gap, 24 * 60) / 2) * MINUTE);
  return { day: isoDay(lastPlayedAt ?? middle, timeZone), started: null, ended: null };
}

/** Records play with known hours: more of the latest session if it follows on, or a new one. */
async function addTimedSession(
  tx: DbOrTx,
  saveId: string,
  source: ImportSource,
  play: { day: string; started: Date; ended: Date; minutes: number },
) {
  const [latest] = await tx
    .select({ id: playSessions.id, minutes: playSessions.minutes, endedAt: playSessions.endedAt })
    .from(playSessions)
    .where(
      and(
        eq(playSessions.saveId, saveId),
        eq(playSessions.source, source),
        sql`${playSessions.endedAt} is not null`,
      ),
    )
    .orderBy(desc(playSessions.endedAt))
    .limit(1);
  const total = (latest?.minutes ?? 0) + play.minutes;
  if (
    latest?.endedAt &&
    total <= MAX_SESSION_MINUTES &&
    play.started.getTime() - latest.endedAt.getTime() <= SAME_SESSION_MINUTES * MINUTE
  ) {
    await tx
      .update(playSessions)
      .set({ minutes: total, endedAt: play.ended })
      .where(eq(playSessions.id, latest.id));
    return;
  }
  await tx
    .insert(playSessions)
    .values({
      saveId,
      playedOn: play.day,
      minutes: play.minutes,
      startedAt: play.started,
      endedAt: play.ended,
      source,
      externalKey: `${source}:${play.started.toISOString()}`,
    })
    .onConflictDoNothing();
}

/**
 * Gives the games of a first reading a save and a status, in a few statements however many there
 * are. The saves count as imported: nobody played 300 games today, so they stay out of
 * followers' feeds and the year in review.
 */
async function addBaseline(tx: DbOrTx, userId: string, entries: PlaytimeEntry[], now: Date) {
  const recentCutoff = now.getTime() - 14 * 86_400_000;
  const playing = new Map<string, boolean>();
  for (const e of entries) {
    if (!e.gameId || e.minutesTotal <= 0) continue;
    const recent = (e.recentMinutes ?? 0) > 0 || (e.lastPlayedAt?.getTime() ?? 0) >= recentCutoff;
    playing.set(e.gameId, playing.get(e.gameId) || recent);
  }
  const gameIds = [...playing.keys()];
  if (gameIds.length === 0) return 0;
  const saved = new Set(
    (
      await tx
        .selectDistinct({ gameId: saves.gameId })
        .from(saves)
        .where(and(eq(saves.userId, userId), inArray(saves.gameId, gameIds)))
    ).map((s) => s.gameId),
  );
  const missing = gameIds.filter((id) => !saved.has(id));
  for (let i = 0; i < missing.length; i += 500)
    await tx
      .insert(saves)
      .values(
        missing
          .slice(i, i + 500)
          .map((gameId) => ({ userId, gameId, importedAt: now, syncedFrom: "steam" as const })),
      );
  for (let i = 0; i < gameIds.length; i += 500)
    await tx
      .insert(libraryEntries)
      .values(
        gameIds.slice(i, i + 500).map((gameId) => ({
          userId,
          gameId,
          status: playing.get(gameId) ? ("playing" as const) : ("paused" as const),
        })),
      )
      .onConflictDoNothing();
  const recent = gameIds.filter((id) => playing.get(id));
  if (recent.length > 0)
    await tx
      .update(libraryEntries)
      .set({ status: "playing", updatedAt: now })
      .where(
        and(
          eq(libraryEntries.userId, userId),
          inArray(libraryEntries.gameId, recent),
          inArray(libraryEntries.status, [...RESUMABLE]),
        ),
      );
  for (let i = 0; i < missing.length; i += 500)
    await recomputeGameStatsFor(tx, missing.slice(i, i + 500));
  return gameIds.length;
}

/**
 * Turns a library's total playtimes into play sessions (Steam reports totals, not sessions).
 * The first reading is the baseline: those games get a save and a status, no sessions, since
 * nobody can say when that time was played. After that, whatever a total grew by since the last
 * reading was just played, and becomes a session (placePlay says when).
 */
export async function applyPlaytime(
  db: DbOrTx,
  userId: string,
  provider: "steam",
  entries: PlaytimeEntry[],
  now = new Date(),
  /** The Steam account the totals were read from. */
  readFrom?: string,
) {
  return db.transaction(async (tx) => {
    const mine = and(
      eq(connectedAccounts.userId, userId),
      eq(connectedAccounts.provider, provider),
    );
    // Locked: two syncs at once would both count the same new minutes.
    const [linked] = await tx
      .select({
        externalId: connectedAccounts.externalId,
        since: connectedAccounts.playtimeSyncedAt,
        timeZone: connectedAccounts.timeZone,
      })
      .from(connectedAccounts)
      .where(mine)
      .for("update");
    // Disconnected, or another account in its place, while Steam was answering.
    if (readFrom !== undefined && linked?.externalId !== readFrom)
      return { tracked: 0, sessionMinutes: 0 };
    const snapshots = await tx
      .select()
      .from(playtimeSnapshots)
      .where(and(eq(playtimeSnapshots.userId, userId), eq(playtimeSnapshots.provider, provider)));
    const previous = new Map(snapshots.map((s) => [s.externalGameId, s]));
    const lastWrite = snapshots.reduce<Date | null>(
      (latest, s) => (latest && latest > s.updatedAt ? latest : s.updatedAt),
      null,
    );
    const window: PlayWindow = {
      since: linked?.since ?? lastWrite,
      now,
      timeZone: linked?.timeZone ?? null,
    };

    const baseline: PlaytimeEntry[] = [];
    const changed: PlaytimeEntry[] = [];
    const touched = new Set<string>();
    let sessionMinutes = 0;
    for (const entry of entries) {
      const before = previous.get(entry.externalGameId);
      let delta = 0;
      if (before) delta = entry.minutesTotal - before.minutesTotal;
      // A game that wasn't in the library last time: only what Steam says was played lately is
      // new. The rest may be from before (a library that was private, a shared game).
      else if (linked?.since) delta = Math.min(entry.minutesTotal, entry.recentMinutes ?? 0);
      // Known before, but only now in our catalogue.
      const arrived = before !== undefined && before.gameId === null && entry.gameId !== null;
      if (delta <= 0 && (!before || arrived)) baseline.push(entry);
      else if (delta > 0 && entry.gameId) {
        const gameId = entry.gameId;
        const { day, started, ended } = placePlay(delta, entry.lastPlayedAt, window);
        await nudgeStatus(tx, userId, gameId, "playing");
        const saveId = await ensureSave(tx, userId, gameId, day, provider);
        if (started && ended && delta <= MAX_SESSION_MINUTES) {
          await addTimedSession(tx, saveId, provider, { day, started, ended, minutes: delta });
        } else {
          // Spread anything over a day backwards from the day it was last played.
          let on = day;
          for (let left = delta; left > 0; left -= MAX_SESSION_MINUTES) {
            const minutes = Math.min(left, MAX_SESSION_MINUTES);
            await upsertDailySession(tx, saveId, {
              source: provider,
              day: on,
              minutes,
              note: "",
              mode: "add",
            });
            on = dayBefore(on);
          }
        }
        sessionMinutes += delta;
        touched.add(gameId);
      }
      // Most of a library doesn't change between readings: write only what did. A lower total
      // (an answer that arrives late, a refund) never replaces a higher one.
      if (
        !before ||
        delta > 0 ||
        before.gameId !== entry.gameId ||
        (entry.lastPlayedAt && before.lastPlayedAt?.getTime() !== entry.lastPlayedAt.getTime())
      )
        changed.push(entry);
    }

    const imported = await addBaseline(tx, userId, baseline, now);
    for (let i = 0; i < changed.length; i += 500)
      await tx
        .insert(playtimeSnapshots)
        .values(
          changed.slice(i, i + 500).map((entry) => ({
            userId,
            provider,
            externalGameId: entry.externalGameId,
            gameId: entry.gameId,
            minutesTotal: entry.minutesTotal,
            lastPlayedAt: entry.lastPlayedAt,
            updatedAt: now,
          })),
        )
        .onConflictDoUpdate({
          target: [
            playtimeSnapshots.userId,
            playtimeSnapshots.provider,
            playtimeSnapshots.externalGameId,
          ],
          set: {
            gameId: sql`excluded.game_id`,
            minutesTotal: sql`greatest(${playtimeSnapshots.minutesTotal}, excluded.minutes_total)`,
            lastPlayedAt: sql`coalesce(excluded.last_played_at, ${playtimeSnapshots.lastPlayedAt})`,
            updatedAt: now,
          },
        });
    await recomputeGameStatsFor(tx, [...touched]);
    await tx.update(connectedAccounts).set({ playtimeSyncedAt: now }).where(mine);
    return { tracked: imported + touched.size, sessionMinutes };
  });
}

export interface MatchDay {
  day: string;
  minutes: number;
  matches: number;
  wins: number;
  champions: string[];
  /** When the first match started and the last one ended. */
  startedAt: Date;
  endedAt: Date;
}

/** Groups matches into the player's days ("3 matches · 2 wins · Jinx, Ahri"). */
export function groupMatchesByDay(
  matches: { startedAt: Date; durationSeconds: number; win: boolean; champion: string }[],
  timeZone?: string | null,
): MatchDay[] {
  const days = new Map<string, MatchDay>();
  for (const m of matches) {
    const day = isoDay(m.startedAt, timeZone);
    const endedAt = new Date(m.startedAt.getTime() + m.durationSeconds * 1000);
    const d = days.get(day) ?? {
      day,
      minutes: 0,
      matches: 0,
      wins: 0,
      champions: [],
      startedAt: m.startedAt,
      endedAt,
    };
    if (m.startedAt < d.startedAt) d.startedAt = m.startedAt;
    if (endedAt > d.endedAt) d.endedAt = endedAt;
    d.minutes += m.durationSeconds / 60;
    d.matches += 1;
    d.wins += m.win ? 1 : 0;
    if (!d.champions.includes(m.champion)) d.champions.push(m.champion);
    days.set(day, d);
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/**
 * Writes match days as sessions on the game's save: one a day, replaced on every sync.
 * `partialDay` is the first day read, which may have more matches than were read: it never
 * replaces a longer one. Every day after it is known whole.
 */
export async function applyMatchDays(
  db: DbOrTx,
  userId: string,
  gameId: string,
  days: MatchDay[],
  options: { readFrom?: string; readAt?: Date; partialDay?: string } = {},
) {
  return db.transaction(async (tx) => {
    const mine = and(eq(connectedAccounts.userId, userId), eq(connectedAccounts.provider, "riot"));
    const [linked] = await tx
      .select({ externalId: connectedAccounts.externalId })
      .from(connectedAccounts)
      .where(mine)
      .for("update");
    // Disconnected, or another account in its place, while Riot was answering.
    if (options.readFrom !== undefined && linked?.externalId !== options.readFrom) return 0;
    if (options.readAt)
      await tx.update(connectedAccounts).set({ playtimeSyncedAt: options.readAt }).where(mine);
    const [first] = days;
    if (!first) return 0;
    const ofGame = and(eq(saves.userId, userId), eq(saves.gameId, gameId));
    const [before] = await tx
      .select({ lastMatch: sql<string | null>`max(${playSessions.endedAt})` })
      .from(playSessions)
      .innerJoin(saves, eq(saves.id, playSessions.saveId))
      .where(and(ofGame, eq(playSessions.source, "riot")));
    // Only for matches we hadn't seen: a player who paused the game after the others meant it.
    const seen = before?.lastMatch ? new Date(before.lastMatch) : null;
    if (!seen || days.some((d) => d.endedAt > seen))
      await nudgeStatus(tx, userId, gameId, "playing");
    const saveId = await ensureSave(tx, userId, gameId, first.day, "riot");
    // The same matches fall on other days once we know the player's time zone, or it changes, and
    // go to another save once they start one. Under their old day they'd count twice.
    await tx.execute(sql`
      delete from play_sessions ps using ${saves}
       where ${ofGame} and ps.save_id = ${saves.id} and ps.source = 'riot'
         and ${options.partialDay ? sql`ps.played_on > ${options.partialDay}` : sql`ps.played_on >= ${first.day}`}
         and (ps.save_id <> ${saveId} or ps.played_on::text not in (${sql.join(
           days.map((d) => sql`${d.day}`),
           sql`, `,
         )}))`);
    for (const d of days) {
      const note = `${d.matches} ${d.matches === 1 ? "match" : "matches"} · ${d.wins} ${
        d.wins === 1 ? "win" : "wins"
      } · ${d.champions.slice(0, 4).join(", ")}`;
      await upsertDailySession(tx, saveId, {
        source: "riot",
        day: d.day,
        minutes: d.minutes,
        note,
        mode: d.day === options.partialDay ? "raise" : "set",
        startedAt: d.startedAt,
        endedAt: d.endedAt,
      });
    }
    await recomputeGameStats(tx, gameId);
    return days.length;
  });
}

/**
 * Whether a connected account says when a player plays the game a query is about, so that nobody has
 * to write it down.
 */
export const trackedGame = (userId: string) => sql<boolean>`(
  exists (select 1 from ${playtimeSnapshots} read
           where read.user_id = ${userId} and read.game_id = ${outerGameId})
  or ("games"."slug" = 'league-of-legends' and exists (
    select 1 from ${connectedAccounts} riot
     where riot.user_id = ${userId} and riot.provider = 'riot')))`;

/** Whether a connected account says when a player plays a game (trackedGame, for one). */
export async function isTracked(db: DbOrTx, userId: string, gameId: string) {
  const [row] = await db
    .select({ tracked: trackedGame(userId) })
    .from(games)
    .where(eq(games.id, gameId));
  return row?.tracked ?? false;
}

/** Imported total playtime per game, for showing "312 h on Steam". */
export async function getImportedPlaytime(db: DbOrTx, userId: string, gameId: string) {
  const [row] = await db
    .select({ minutes: sql<number>`coalesce(sum(${playtimeSnapshots.minutesTotal}), 0)::int` })
    .from(playtimeSnapshots)
    .where(and(eq(playtimeSnapshots.userId, userId), eq(playtimeSnapshots.gameId, gameId)));
  return row?.minutes ?? 0;
}

import type { DbOrTx } from "@memcard/db";
import {
  connectedAccounts,
  libraryEntries,
  playSessions,
  playtimeSnapshots,
  saves,
} from "@memcard/db/schema";
import { and, desc, eq, sql } from "drizzle-orm";
import { CoreError } from "./errors.ts";
import { recomputeGameStats } from "./stats.ts";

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
    if (replaced)
      await tx
        .delete(playtimeSnapshots)
        .where(
          and(eq(playtimeSnapshots.userId, userId), eq(playtimeSnapshots.provider, input.provider)),
        );
    const [row] = await tx
      .insert(connectedAccounts)
      .values(values)
      .onConflictDoUpdate({
        target: [connectedAccounts.userId, connectedAccounts.provider],
        set: replaced ? { ...values, encryptedApiKey: null, lastSyncedAt: null } : values,
      })
      .returning();
    return row;
  });
}

/** Removes the connection and its snapshots. Saves and sessions already imported stay. */
export async function disconnectAccount(db: DbOrTx, userId: string, provider: AccountProvider) {
  await db.transaction(async (tx) => {
    await tx
      .delete(connectedAccounts)
      .where(and(eq(connectedAccounts.userId, userId), eq(connectedAccounts.provider, provider)));
    await tx
      .delete(playtimeSnapshots)
      .where(and(eq(playtimeSnapshots.userId, userId), eq(playtimeSnapshots.provider, provider)));
  });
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
const RESUMABLE = new Set(["queued", "wishlist", "paused"]);

function isoDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

/** The user's most recent save for a game, created if they have none. */
async function ensureSave(tx: DbOrTx, userId: string, gameId: string) {
  const [existing] = await tx
    .select({ id: saves.id })
    .from(saves)
    .where(and(eq(saves.userId, userId), eq(saves.gameId, gameId)))
    .orderBy(desc(saves.createdAt))
    .limit(1);
  if (existing) return existing.id;
  const [created] = await tx.insert(saves).values({ userId, gameId }).returning({ id: saves.id });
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
  if (current && !(status === "playing" && RESUMABLE.has(current.status))) return;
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
 * reports deltas); `set` replaces (Riot reports the whole day each time).
 */
async function upsertDailySession(
  tx: DbOrTx,
  saveId: string,
  input: { source: ImportSource; day: string; minutes: number; note: string; mode: "add" | "set" },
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
    })
    .onConflictDoUpdate({
      target: [playSessions.saveId, playSessions.externalKey],
      set:
        input.mode === "add"
          ? {
              minutes: sql`least(${MAX_SESSION_MINUTES}, coalesce(${playSessions.minutes}, 0) + ${minutes})`,
            }
          : { minutes, note: input.note },
    });
}

export interface PlaytimeEntry {
  gameId: string;
  externalGameId: string;
  minutesTotal: number;
  lastPlayedAt: Date | null;
}

/**
 * Applies a library's total playtimes (Steam reports totals, not sessions).
 * The first time we see a game, its total becomes the baseline and the game
 * gets a status and a save; afterwards, any increase becomes a diary session
 * on the day it was played.
 */
export async function applyPlaytime(
  db: DbOrTx,
  userId: string,
  provider: "steam",
  entries: PlaytimeEntry[],
  now = new Date(),
) {
  const recentCutoff = now.getTime() - 14 * 86_400_000;
  let tracked = 0;
  let sessionMinutes = 0;
  await db.transaction(async (tx) => {
    const previous = new Map(
      (
        await tx
          .select()
          .from(playtimeSnapshots)
          .where(
            and(eq(playtimeSnapshots.userId, userId), eq(playtimeSnapshots.provider, provider)),
          )
      ).map((s) => [s.externalGameId, s]),
    );
    const touched = new Set<string>();
    for (const entry of entries) {
      const before = previous.get(entry.externalGameId);
      const delta = before ? entry.minutesTotal - before.minutesTotal : 0;
      if (entry.minutesTotal > 0 && (!before || delta > 0)) {
        const playedRecently = (entry.lastPlayedAt?.getTime() ?? 0) >= recentCutoff;
        await nudgeStatus(
          tx,
          userId,
          entry.gameId,
          before || playedRecently ? "playing" : "paused",
        );
        const saveId = await ensureSave(tx, userId, entry.gameId);
        tracked++;
        // Spread anything over a day backwards from the day it was last played.
        let remaining = delta;
        const day = new Date(entry.lastPlayedAt ?? now);
        while (remaining > 0) {
          const chunk = Math.min(remaining, MAX_SESSION_MINUTES);
          await upsertDailySession(tx, saveId, {
            source: provider,
            day: isoDay(day),
            minutes: chunk,
            note: "",
            mode: "add",
          });
          sessionMinutes += chunk;
          remaining -= chunk;
          day.setUTCDate(day.getUTCDate() - 1);
        }
        touched.add(entry.gameId);
      }
      await tx
        .insert(playtimeSnapshots)
        .values({
          userId,
          provider,
          externalGameId: entry.externalGameId,
          gameId: entry.gameId,
          minutesTotal: entry.minutesTotal,
          lastPlayedAt: entry.lastPlayedAt,
        })
        .onConflictDoUpdate({
          target: [
            playtimeSnapshots.userId,
            playtimeSnapshots.provider,
            playtimeSnapshots.externalGameId,
          ],
          set: {
            gameId: entry.gameId,
            minutesTotal: entry.minutesTotal,
            lastPlayedAt: entry.lastPlayedAt,
            updatedAt: new Date(),
          },
        });
    }
    for (const gameId of touched) await recomputeGameStats(tx, gameId);
  });
  return { tracked, sessionMinutes };
}

export interface MatchDay {
  day: string;
  minutes: number;
  matches: number;
  wins: number;
  champions: string[];
}

/** Groups matches into days ("3 matches · 2 wins · Jinx, Ahri"). Dates are UTC. */
export function groupMatchesByDay(
  matches: { startedAt: Date; durationSeconds: number; win: boolean; champion: string }[],
): MatchDay[] {
  const days = new Map<string, MatchDay>();
  for (const m of matches) {
    const day = isoDay(m.startedAt);
    const d = days.get(day) ?? { day, minutes: 0, matches: 0, wins: 0, champions: [] };
    d.minutes += m.durationSeconds / 60;
    d.matches += 1;
    d.wins += m.win ? 1 : 0;
    if (!d.champions.includes(m.champion)) d.champions.push(m.champion);
    days.set(day, d);
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** Writes match days as sessions on the game's save (one session per day, replaced on re-sync). */
export async function applyMatchDays(db: DbOrTx, userId: string, gameId: string, days: MatchDay[]) {
  if (days.length === 0) return 0;
  await db.transaction(async (tx) => {
    await nudgeStatus(tx, userId, gameId, "playing");
    const saveId = await ensureSave(tx, userId, gameId);
    for (const d of days) {
      const note = `${d.matches} ${d.matches === 1 ? "match" : "matches"} · ${d.wins} ${
        d.wins === 1 ? "win" : "wins"
      } · ${d.champions.slice(0, 4).join(", ")}`;
      await upsertDailySession(tx, saveId, {
        source: "riot",
        day: d.day,
        minutes: d.minutes,
        note,
        mode: "set",
      });
    }
    await recomputeGameStats(tx, gameId);
  });
  return days.length;
}

/** Imported total playtime per game, for showing "312 h on Steam". */
export async function getImportedPlaytime(db: DbOrTx, userId: string, gameId: string) {
  const [row] = await db
    .select({ minutes: sql<number>`coalesce(sum(${playtimeSnapshots.minutesTotal}), 0)::int` })
    .from(playtimeSnapshots)
    .where(and(eq(playtimeSnapshots.userId, userId), eq(playtimeSnapshots.gameId, gameId)));
  return row?.minutes ?? 0;
}

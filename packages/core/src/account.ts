import type { DbOrTx } from "@memcard/db";
import {
  authAccounts,
  authSessions,
  authVerifications,
  communityBookmarks,
  communityHelpful,
  communityNotifications,
  communityReplies,
  communityReports,
  communityThreadFollows,
  communityThreads,
  connectedAccounts,
  contentReports,
  dailyProgress,
  emailDigests,
  follows,
  games,
  hiddenSuggestions,
  libraryEntries,
  listItems,
  listLikes,
  lists,
  moderationNotices,
  notifications,
  platforms,
  playedWith,
  playSessions,
  playtimeSnapshots,
  profileSlots,
  recommendations,
  reportAnswers,
  reviewCommentReports,
  reviewComments,
  reviewLikes,
  reviews,
  saleAlerts,
  saves,
  userBlocks,
  userSuspensions,
  users,
  yearGoals,
} from "@memcard/db/schema";
import {
  type AnyColumn,
  and,
  asc,
  count,
  eq,
  gt,
  inArray,
  isNotNull,
  like,
  lt,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { disconnectAllApps, listConnectedApps } from "./connected-apps.ts";
import { getDailyReminder } from "./daily-reminders.ts";
import { getDiscordChannel } from "./discord.ts";
import { clearEmailChange } from "./email-change.ts";
import { clearEmailVerification } from "./email-verification.ts";
import { notFound } from "./errors.ts";
import { clearLimits } from "./limits.ts";
import { clearResetLinks } from "./password-reset.ts";
import { getPlayTimer } from "./play-timer.ts";
import { listPushDevices, removeAllPushDevices } from "./push.ts";
import { shelfNameFor } from "./safety.ts";
import { clearSuspensionMark } from "./standing.ts";
import { STEAM_SIGN_IN } from "./steam-sign-in.ts";

/**
 * A player's own data, to take with them (GDPR's right to access and to
 * portability): everything they wrote or that was recorded about them, in
 * plain JSON. Secrets never leave: no password hash, sign-in tokens or the
 * encrypted Steam key, only which sign-in methods the account has.
 */
export const EXPORT_VERSION = 1;

const gameRef = { title: games.title, slug: games.slug };
const threadRef = {
  id: communityThreads.id,
  title: communityThreads.title,
  game: games.slug,
};
const blocks = (rating: number | null) => (rating === null ? null : rating / 2);

export async function exportAccountData(
  db: DbOrTx,
  userId: string,
  now = new Date(),
  /** False where the tables for shelves, comments and blocks may not exist yet (previews). */
  options: { social?: boolean } = {},
) {
  const social = options.social ?? true;
  const [user] = await db
    .select({
      handle: users.handle,
      name: users.name,
      email: users.email,
      bio: users.bio,
      picture: users.image,
      joinedAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, userId));
  if (!user) throw notFound("User");

  // Two waves of parallel queries, to leave the connection pool room.
  const [saveRows, sessionRows, library, slots, following, followers] = await Promise.all([
    db
      .select({
        id: saves.id,
        game: gameRef,
        platform: platforms.name,
        startedOn: saves.startedOn,
        finishedOn: saves.finishedOn,
        rating: saves.rating,
        replay: saves.isReplay,
        loggedAt: saves.createdAt,
        importedAt: saves.importedAt,
        reviewBody: reviews.body,
        reviewSpoilers: reviews.hasSpoilers,
        reviewWrittenAt: reviews.createdAt,
        reviewHidden: social ? reviews.isHidden : sql<boolean>`false`,
      })
      .from(saves)
      .innerJoin(games, eq(games.id, saves.gameId))
      .leftJoin(platforms, eq(platforms.id, saves.platformId))
      .leftJoin(reviews, eq(reviews.saveId, saves.id))
      .where(eq(saves.userId, userId))
      .orderBy(asc(saves.createdAt)),
    db
      .select({
        saveId: playSessions.saveId,
        playedOn: playSessions.playedOn,
        minutes: playSessions.minutes,
        startedAt: playSessions.startedAt,
        endedAt: playSessions.endedAt,
        note: playSessions.note,
        source: playSessions.source,
      })
      .from(playSessions)
      .innerJoin(saves, eq(saves.id, playSessions.saveId))
      .where(eq(saves.userId, userId))
      .orderBy(asc(playSessions.playedOn)),
    db
      .select({
        game: gameRef,
        status: libraryEntries.status,
        syncedFrom: libraryEntries.syncedFrom,
        updatedAt: libraryEntries.updatedAt,
      })
      .from(libraryEntries)
      .innerJoin(games, eq(games.id, libraryEntries.gameId))
      .where(eq(libraryEntries.userId, userId))
      .orderBy(asc(libraryEntries.createdAt)),
    db
      .select({ position: profileSlots.position, game: gameRef })
      .from(profileSlots)
      .innerJoin(games, eq(games.id, profileSlots.gameId))
      .where(eq(profileSlots.userId, userId))
      .orderBy(asc(profileSlots.position)),
    db
      .select({ handle: users.handle, since: follows.createdAt })
      .from(follows)
      .innerJoin(users, eq(users.id, follows.followedId))
      .where(eq(follows.followerId, userId))
      .orderBy(asc(follows.createdAt)),
    db
      .select({ handle: users.handle, since: follows.createdAt })
      .from(follows)
      .innerJoin(users, eq(users.id, follows.followerId))
      .where(eq(follows.followedId, userId))
      .orderBy(asc(follows.createdAt)),
  ]);

  const [threads, replies, bookmarks, daily, connections, playtime, signIns] = await Promise.all([
    db
      .select({
        id: communityThreads.id,
        game: gameRef,
        kind: communityThreads.kind,
        topic: communityThreads.topic,
        title: communityThreads.title,
        body: communityThreads.body,
        hasSpoilers: communityThreads.hasSpoilers,
        createdAt: communityThreads.createdAt,
      })
      .from(communityThreads)
      .innerJoin(games, eq(games.id, communityThreads.gameId))
      .where(eq(communityThreads.authorId, userId))
      .orderBy(asc(communityThreads.createdAt)),
    db
      .select({
        thread: threadRef,
        body: communityReplies.body,
        hasSpoilers: communityReplies.hasSpoilers,
        accepted: communityReplies.isAccepted,
        createdAt: communityReplies.createdAt,
      })
      .from(communityReplies)
      .innerJoin(communityThreads, eq(communityThreads.id, communityReplies.threadId))
      .innerJoin(games, eq(games.id, communityThreads.gameId))
      .where(eq(communityReplies.authorId, userId))
      .orderBy(asc(communityReplies.createdAt)),
    db
      .select({ thread: threadRef, savedAt: communityBookmarks.createdAt })
      .from(communityBookmarks)
      .innerJoin(communityThreads, eq(communityThreads.id, communityBookmarks.threadId))
      .innerJoin(games, eq(games.id, communityThreads.gameId))
      .where(eq(communityBookmarks.userId, userId)),
    db
      .select({
        day: dailyProgress.day,
        guesses: dailyProgress.guesses,
        points: dailyProgress.points,
        completedAt: dailyProgress.completedAt,
      })
      .from(dailyProgress)
      .where(eq(dailyProgress.userId, userId))
      .orderBy(asc(dailyProgress.day)),
    db
      .select({
        provider: connectedAccounts.provider,
        externalId: connectedAccounts.externalId,
        displayName: connectedAccounts.displayName,
        avatarUrl: connectedAccounts.avatarUrl,
        region: connectedAccounts.region,
        timeZone: connectedAccounts.timeZone,
        hasOwnApiKey: sql<boolean>`${connectedAccounts.encryptedApiKey} is not null`,
        connectedAt: connectedAccounts.createdAt,
        lastSyncedAt: connectedAccounts.lastSyncedAt,
        friendsCanFindYouSince: connectedAccounts.findableSince,
        wishlistBroughtUntil: connectedAccounts.wishlistUntil,
      })
      .from(connectedAccounts)
      .where(eq(connectedAccounts.userId, userId)),
    db
      .select({
        provider: playtimeSnapshots.provider,
        externalGameId: playtimeSnapshots.externalGameId,
        game: games.title,
        minutesTotal: playtimeSnapshots.minutesTotal,
        lastPlayedAt: playtimeSnapshots.lastPlayedAt,
      })
      .from(playtimeSnapshots)
      .leftJoin(games, eq(games.id, playtimeSnapshots.gameId))
      .where(eq(playtimeSnapshots.userId, userId)),
    db
      .select({ method: authAccounts.providerId })
      .from(authAccounts)
      .where(eq(authAccounts.userId, userId)),
  ]);

  const author = alias(users, "author");
  const actor = alias(users, "actor");
  const [likesGiven, shelfLikes, inbox, listRows, listGames, commentsWritten, commentReports] =
    await Promise.all([
      db
        .select({
          review: reviewLikes.saveId,
          game: gameRef,
          author: author.handle,
          likedAt: reviewLikes.createdAt,
        })
        .from(reviewLikes)
        .innerJoin(saves, eq(saves.id, reviewLikes.saveId))
        .innerJoin(games, eq(games.id, saves.gameId))
        .innerJoin(author, eq(author.id, saves.userId))
        .where(eq(reviewLikes.userId, userId))
        .orderBy(asc(reviewLikes.createdAt)),
      social
        ? db
            .select({
              shelf: { id: lists.id, title: shelfNameFor(userId) },
              owner: author.handle,
              likedAt: listLikes.createdAt,
            })
            .from(listLikes)
            .innerJoin(lists, eq(lists.id, listLikes.listId))
            .innerJoin(author, eq(author.id, lists.userId))
            .where(eq(listLikes.userId, userId))
            .orderBy(asc(listLikes.createdAt))
        : Promise.resolve([]),
      db
        .select({
          kind: notifications.kind,
          from: actor.handle,
          review: notifications.saveId,
          shelf: social ? notifications.listId : sql<string | null>`null`,
          comment: social ? notifications.commentId : sql<string | null>`null`,
          // The one that came out or is on sale, which nobody did.
          game: gameRef,
          badge: notifications.badge,
          readAt: notifications.readAt,
          createdAt: notifications.createdAt,
        })
        .from(notifications)
        .leftJoin(actor, eq(actor.id, notifications.actorId))
        .leftJoin(games, eq(games.id, social ? notifications.gameId : sql`null::uuid`))
        .where(eq(notifications.userId, userId))
        .orderBy(asc(notifications.createdAt)),
      social
        ? db
            .select({
              id: lists.id,
              title: lists.title,
              description: lists.description,
              ranked: lists.ranked,
              private: lists.isPrivate,
              hiddenByModerators: lists.isHidden,
              createdAt: lists.createdAt,
              updatedAt: lists.updatedAt,
            })
            .from(lists)
            .where(eq(lists.userId, userId))
            .orderBy(asc(lists.createdAt))
        : Promise.resolve([]),
      social
        ? db
            .select({
              listId: listItems.listId,
              position: listItems.position,
              game: gameRef,
              note: listItems.note,
            })
            .from(listItems)
            .innerJoin(lists, eq(lists.id, listItems.listId))
            .innerJoin(games, eq(games.id, listItems.gameId))
            .where(eq(lists.userId, userId))
            .orderBy(asc(listItems.position))
        : Promise.resolve([]),
      social
        ? db
            .select({
              review: reviewComments.saveId,
              game: gameRef,
              shelf: { id: lists.id, title: shelfNameFor(userId) },
              body: reviewComments.body,
              hasSpoilers: reviewComments.hasSpoilers,
              hiddenByModerators: reviewComments.isHidden,
              writtenAt: reviewComments.createdAt,
              editedAt: reviewComments.updatedAt,
            })
            .from(reviewComments)
            .leftJoin(saves, eq(saves.id, reviewComments.saveId))
            .leftJoin(games, eq(games.id, saves.gameId))
            .leftJoin(lists, eq(lists.id, reviewComments.listId))
            .where(eq(reviewComments.authorId, userId))
            .orderBy(asc(reviewComments.createdAt))
        : Promise.resolve([]),
      social
        ? db
            .select({
              comment: reviewCommentReports.commentId,
              reason: reviewCommentReports.reason,
              details: reviewCommentReports.details,
              reportedAt: reviewCommentReports.createdAt,
              resolvedAt: reviewCommentReports.resolvedAt,
            })
            .from(reviewCommentReports)
            .where(eq(reviewCommentReports.reporterId, userId))
            .orderBy(asc(reviewCommentReports.createdAt))
        : Promise.resolve([]),
    ]);

  const assistants = await listConnectedApps(db, userId);
  const [signedIn, threadFollows, helpful, reports, communityInbox] = await Promise.all([
    // Where the account is signed in. Never the session token itself.
    db
      .select({
        createdAt: authSessions.createdAt,
        expiresAt: authSessions.expiresAt,
        ipAddress: authSessions.ipAddress,
        userAgent: authSessions.userAgent,
      })
      .from(authSessions)
      .where(eq(authSessions.userId, userId))
      .orderBy(asc(authSessions.createdAt)),
    db
      .select({ thread: threadRef, since: communityThreadFollows.createdAt })
      .from(communityThreadFollows)
      .innerJoin(communityThreads, eq(communityThreads.id, communityThreadFollows.threadId))
      .innerJoin(games, eq(games.id, communityThreads.gameId))
      .where(eq(communityThreadFollows.userId, userId)),
    db
      .select({ thread: threadRef, markedAt: communityHelpful.createdAt })
      .from(communityHelpful)
      .innerJoin(communityThreads, eq(communityThreads.id, communityHelpful.threadId))
      .innerJoin(games, eq(games.id, communityThreads.gameId))
      .where(eq(communityHelpful.userId, userId)),
    db
      .select({
        thread: threadRef,
        reason: communityReports.reason,
        // Read this way, since previews' database may not have the column yet.
        details: sql<string>`coalesce(to_jsonb(${communityReports}) ->> 'details', '')`,
        reportedAt: communityReports.createdAt,
      })
      .from(communityReports)
      .innerJoin(communityThreads, eq(communityThreads.id, communityReports.threadId))
      .innerJoin(games, eq(games.id, communityThreads.gameId))
      .where(eq(communityReports.reporterId, userId)),
    db
      .select({
        kind: communityNotifications.kind,
        thread: threadRef,
        readAt: communityNotifications.readAt,
        createdAt: communityNotifications.createdAt,
      })
      .from(communityNotifications)
      .innerJoin(communityThreads, eq(communityThreads.id, communityNotifications.threadId))
      .innerJoin(games, eq(games.id, communityThreads.gameId))
      .where(eq(communityNotifications.userId, userId)),
  ]);

  const [blocked, contentReportsFiled, moderation, answers, notForThem] = social
    ? await Promise.all([
        // Who they blocked. Never who blocked them: blocks are private to the blocker.
        db
          .select({ handle: users.handle, since: userBlocks.createdAt })
          .from(userBlocks)
          .innerJoin(users, eq(users.id, userBlocks.blockedId))
          .where(eq(userBlocks.blockerId, userId))
          .orderBy(asc(userBlocks.createdAt)),
        db
          .select({
            kind: contentReports.kind,
            review: contentReports.saveId,
            shelf: contentReports.listId,
            reason: contentReports.reason,
            details: contentReports.details,
            reportedAt: contentReports.createdAt,
            resolvedAt: contentReports.resolvedAt,
          })
          .from(contentReports)
          .where(eq(contentReports.reporterId, userId))
          .orderBy(asc(contentReports.createdAt)),
        db
          .select({
            subject: moderationNotices.subject,
            reason: moderationNotices.reason,
            title: moderationNotices.title,
            createdAt: moderationNotices.createdAt,
            suspendedUntil: userSuspensions.until,
            suspensionEndedAt: userSuspensions.endedAt,
            note: sql<string>`coalesce(${userSuspensions.note}, ${moderationNotices.note})`,
            appeal: moderationNotices.appeal,
            appealedAt: moderationNotices.appealedAt,
            answer: moderationNotices.answer,
            answeredAt: moderationNotices.answeredAt,
            undoneAt: moderationNotices.undoneAt,
          })
          .from(moderationNotices)
          .leftJoin(userSuspensions, eq(userSuspensions.id, moderationNotices.targetId))
          .where(eq(moderationNotices.userId, userId))
          .orderBy(asc(moderationNotices.createdAt)),
        db
          .select({
            subject: reportAnswers.subject,
            title: reportAnswers.title,
            outcome: reportAnswers.outcome,
            decidedAt: reportAnswers.createdAt,
          })
          .from(reportAnswers)
          .where(eq(reportAnswers.userId, userId))
          .orderBy(asc(reportAnswers.createdAt)),
        db
          .select({ game: gameRef, since: hiddenSuggestions.createdAt })
          .from(hiddenSuggestions)
          .innerJoin(games, eq(games.id, hiddenSuggestions.gameId))
          .where(eq(hiddenSuggestions.userId, userId))
          .orderBy(asc(hiddenSuggestions.createdAt)),
      ])
    : [[], [], [], [], []];
  /** Games recommended to or by the player: with whom, and why. */
  const recommended = (own: AnyColumn, other: AnyColumn) =>
    db
      .select({
        game: gameRef,
        handle: users.handle,
        reason: recommendations.reason,
        playedAt: recommendations.playedAt,
        createdAt: recommendations.createdAt,
      })
      .from(recommendations)
      .innerJoin(games, eq(games.id, recommendations.gameId))
      .innerJoin(users, eq(users.id, other))
      .where(eq(own, userId))
      .orderBy(asc(recommendations.createdAt));
  /** On whose saves they're named as played with, and who took whose name off. */
  const namedOn = (own: AnyColumn, other: AnyColumn) =>
    db
      .select({
        save: playedWith.saveId,
        game: gameRef,
        handle: users.handle,
        since: playedWith.createdAt,
        nameTakenOffAt: playedWith.declinedAt,
      })
      .from(playedWith)
      .innerJoin(saves, eq(saves.id, playedWith.saveId))
      .innerJoin(games, eq(games.id, saves.gameId))
      .innerJoin(users, eq(users.id, other))
      .where(eq(own, userId))
      .orderBy(asc(playedWith.createdAt));
  const [pushDevices, goals, given, received, named, namedBy] = social
    ? await Promise.all([
        listPushDevices(db, userId),
        db
          .select({
            year: yearGoals.year,
            target: yearGoals.target,
            setAt: yearGoals.createdAt,
            changedAt: yearGoals.updatedAt,
          })
          .from(yearGoals)
          .where(eq(yearGoals.userId, userId))
          .orderBy(asc(yearGoals.year)),
        recommended(recommendations.fromId, recommendations.toId),
        recommended(recommendations.toId, recommendations.fromId),
        namedOn(saves.userId, playedWith.userId),
        namedOn(playedWith.userId, saves.userId),
      ])
    : [[], [], [], [], [], []];
  // The weekly email's setting (migration 0017; previews may not have it, like the social tables).
  const [[digest], [sales], timer, discord, reminder] = social
    ? await Promise.all([
        db
          .select({ weekly: emailDigests.weekly, lastSentAt: emailDigests.sentAt })
          .from(emailDigests)
          .where(eq(emailDigests.userId, userId)),
        db
          .select({ country: saleAlerts.country, since: saleAlerts.createdAt })
          .from(saleAlerts)
          .where(eq(saleAlerts.userId, userId)),
        getPlayTimer(db, userId),
        getDiscordChannel(db, userId),
        getDailyReminder(db, userId),
      ])
    : [[], [], null, null, null];

  const sessionsBySave = new Map<string, Omit<(typeof sessionRows)[number], "saveId">[]>();
  for (const { saveId, ...session } of sessionRows) {
    const list = sessionsBySave.get(saveId) ?? [];
    list.push(session);
    sessionsBySave.set(saveId, list);
  }

  return {
    format: "memcard-export",
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
    profile: user,
    signInMethods: signIns.map((s) => s.method),
    weeklyEmail: { on: digest?.weekly ?? false, lastSentAt: digest?.lastSentAt ?? null },
    /** Whether they hear about sales on Steam, and whose prices they see. */
    saleAlerts: sales ?? null,
    /** Whether they're reminded of the daily puzzle in the evening, and where that is. */
    dailyReminder: reminder,
    /** What they're playing right now, on a clock of theirs. */
    playTimer: timer
      ? { game: timer.game.slug, since: timer.startedAt, seenByPeopleYouFollow: timer.shared }
      : null,
    /** Where what they finish and review is posted. Not its address: whoever has it can post. */
    discordChannel: discord ? { webhook: discord.name, since: discord.since } : null,
    /** Where they get notifications with memcard closed. */
    notificationDevices: pushDevices.map(({ name, since }) => ({ name, since })),
    saves: saveRows.map((s) => ({
      game: s.game,
      platform: s.platform,
      startedOn: s.startedOn,
      finishedOn: s.finishedOn,
      /** Rating in blocks, 0.5 to 5. */
      rating: blocks(s.rating),
      replay: s.replay,
      loggedAt: s.loggedAt,
      /** When it came in from an import (a CSV), or null if logged here. */
      importedAt: s.importedAt,
      review:
        s.reviewBody === null
          ? null
          : {
              body: s.reviewBody,
              hasSpoilers: s.reviewSpoilers,
              writtenAt: s.reviewWrittenAt,
              hiddenByModerators: Boolean(s.reviewHidden),
            },
      /** Who they played it with, except for those who took their name off. */
      playedWith: named
        .filter((one) => one.save === s.id && !one.nameTakenOffAt)
        .map((one) => one.handle),
      sessions: sessionsBySave.get(s.id) ?? [],
    })),
    /** Other people's saves that name them as played with. */
    namedInSaves: namedBy.map(({ save: _, handle, ...one }) => ({ ...one, by: handle })),
    library,
    slots,
    /** How many games they want to finish, per year. */
    goals,
    /** Games they said aren't for them, so we don't suggest them. */
    notForMe: notForThem,
    /** Games they recommended (to whom), and the ones people recommended to them (from whom). */
    recommendations: { given, received },
    lists: listRows.map(({ id, ...list }) => ({
      ...list,
      games: listGames.filter((g) => g.listId === id).map(({ listId: _, ...item }) => item),
    })),
    likedReviews: likesGiven,
    likedShelves: shelfLikes,
    comments: commentsWritten,
    commentReports,
    /** Reviews, shelves and profiles they reported. */
    reports: contentReportsFiled,
    /** What moderators decided about what they reported. */
    reportAnswers: answers,
    /** What moderators decided about them and why, their appeals and the answers. */
    moderation,
    blocked,
    notifications: inbox,
    following,
    followers,
    community: {
      threads,
      replies,
      bookmarks,
      followedThreads: threadFollows,
      helpfulVotes: helpful,
      reports,
      notifications: communityInbox,
    },
    sessions: signedIn,
    daily,
    connectedAccounts: connections,
    connectedAssistants: assistants,
    playtime,
  };
}

export type AccountExport = Awaited<ReturnType<typeof exportAccountData>>;

/**
 * A Google or Discord sign-in was just linked to an existing account by its
 * email address. That provider has proven the address, but a password on the
 * account may have been set by someone else: anyone can sign up with another
 * person's address, and once its owner verifies it (or signs in with Google),
 * the account becomes theirs. So the password goes, and the Steam account that
 * signs in to it, which may be theirs too, with every session, assistant and
 * device that gets notifications. The owner can set a new one with "Forgot your
 * password?". Returns whether there was anything of the sort.
 */
export async function secureLinkedAccount(db: DbOrTx, userId: string) {
  return db.transaction(async (tx) => {
    const removed = await tx
      .delete(authAccounts)
      .where(
        and(
          eq(authAccounts.userId, userId),
          inArray(authAccounts.providerId, ["credential", STEAM_SIGN_IN]),
        ),
      )
      .returning({ id: authAccounts.id });
    if (removed.length === 0) return false;
    await tx.delete(authSessions).where(eq(authSessions.userId, userId));
    await disconnectAllApps(tx, userId);
    await removeAllPushDevices(tx, userId);
    await clearEmailChange(tx, userId);
    // The provider vouched for the address, so it no longer waits to be verified.
    await clearEmailVerification(tx, userId);
    return true;
  });
}

/**
 * A new password was set through a link sent to the account's address. What
 * the old password had left open goes: other links, a change of address that
 * was waiting, connected assistants, notifications on other devices, and signing
 * in with Steam, which the owner can turn on again. Following the link also
 * proves the address, so it no longer waits to be verified.
 */
export async function secureResetAccount(db: DbOrTx, userId: string) {
  await db.transaction(async (tx) => {
    await clearResetLinks(tx, userId);
    await clearEmailChange(tx, userId);
    await disconnectAllApps(tx, userId);
    await removeAllPushDevices(tx, userId);
    await tx
      .delete(authAccounts)
      .where(and(eq(authAccounts.userId, userId), eq(authAccounts.providerId, STEAM_SIGN_IN)));
    await tx.update(users).set({ emailVerified: true }).where(eq(users.id, userId));
    await clearEmailVerification(tx, userId);
  });
}

/** Whether the account signs in with a password (so deleting it asks for that password). */
export async function hasPassword(db: DbOrTx, userId: string) {
  const [row] = await db
    .select({ id: authAccounts.id })
    .from(authAccounts)
    .where(
      and(
        eq(authAccounts.userId, userId),
        eq(authAccounts.providerId, "credential"),
        isNotNull(authAccounts.password),
      ),
    );
  return Boolean(row);
}

/**
 * Password checks when deleting an account, at most five an hour: the
 * password is what stops someone holding a stolen session from deleting the
 * account, so it can't be guessed without limit. Each check is reserved before
 * the password is verified (so parallel requests can't all slip under the
 * limit) and kept only if the password was wrong. Recorded next to Better
 * Auth's own tokens.
 */
export const MAX_DELETE_ATTEMPTS_PER_HOUR = 5;
const HOUR = 60 * 60 * 1000;
const ATTEMPT = "delete-account-attempt:";
const attempts = like(authVerifications.identifier, `${ATTEMPT}%`);

/** Reserves one password check; null when the limit is reached. */
export async function reserveDeleteAttempt(db: DbOrTx, userId: string, now = new Date()) {
  await db.delete(authVerifications).where(and(attempts, lt(authVerifications.expiresAt, now)));
  const id = crypto.randomUUID();
  await db.insert(authVerifications).values({
    id,
    identifier: `${ATTEMPT}${id}`,
    value: userId,
    expiresAt: new Date(now.getTime() + HOUR),
    createdAt: now,
    updatedAt: now,
  });
  const [row] = await db
    .select({ n: count() })
    .from(authVerifications)
    .where(
      and(
        attempts,
        eq(authVerifications.value, userId),
        gt(authVerifications.createdAt, new Date(now.getTime() - HOUR)),
      ),
    );
  if ((row?.n ?? 0) > MAX_DELETE_ATTEMPTS_PER_HOUR) {
    await releaseDeleteAttempt(db, id);
    return null;
  }
  return id;
}

/** Gives a reserved check back: the password was right, or it was never checked. */
export async function releaseDeleteAttempt(db: DbOrTx, attemptId: string) {
  await db.delete(authVerifications).where(eq(authVerifications.id, attemptId));
}

/** The games a player has saves for: their stats change when the account goes. */
export async function listSavedGameIds(db: DbOrTx, userId: string) {
  const rows = await db
    .selectDistinct({ gameId: saves.gameId })
    .from(saves)
    .where(eq(saves.userId, userId));
  return rows.map((r) => r.gameId);
}

/**
 * What a deleted account leaves outside the cascade, all in auth_verifications
 * keyed by the user id: its password-check reservations and unused reset
 * links, write counters and its verification and suspension marks are deleted; its reset-email
 * records stay (the site's daily limit counts them) but lose the id.
 */
export async function forgetDeletedAccount(db: DbOrTx, userId: string) {
  await clearLimits(db, userId);
  await clearEmailVerification(db, userId);
  await clearSuspensionMark(db, userId);
  await clearEmailChange(db, userId);
  await db
    .delete(authVerifications)
    .where(
      and(
        eq(authVerifications.value, userId),
        or(attempts, like(authVerifications.identifier, "reset-password:%")),
      ),
    );
  await db
    .update(authVerifications)
    .set({ value: "" })
    .where(
      and(
        eq(authVerifications.value, userId),
        like(authVerifications.identifier, "reset-email-sent:%"),
      ),
    );
}

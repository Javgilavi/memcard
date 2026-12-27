import { countModerationWork, inboxIds, listInbox } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MiniCard } from "@/components/game/game-card";
import { MarkInboxRead } from "@/components/layout/mark-inbox-read";
import { Avatar } from "@/components/profile/avatar";
import { BadgeArt } from "@/components/profile/badge-art";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { communityAvailable } from "@/lib/community-availability";
import { formatMonthShort, formatRelative } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import { describeNews } from "@/lib/inbox";
import { pushOnHere } from "@/lib/push";
import { requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { markInboxReadAction } from "./actions";

export const metadata: Metadata = { title: t("inbox.title"), robots: { index: false } };

/**
 * Everything that concerns the player: likes, comments, followers, replies, games they were waiting
 * for or that are on sale, their year or month when it's over, badges, and what moderators decided.
 */
export default async function NotificationsPage() {
  if (!socialAvailable()) notFound();
  const viewer = await requireViewer("/notifications");
  const db = getDb();
  const community = communityAvailable();
  const [items, waiting, push] = await Promise.all([
    listInbox(db, viewer.id, { community }),
    community ? countModerationWork(db, viewer.id) : 0,
    pushOnHere(),
  ]);
  const unread = items.filter((item) => !item.read);

  return (
    <PageTransition>
      <div className="mx-auto max-w-2xl space-y-6">
        <h1 className="font-display text-3xl font-bold">{t("inbox.title")}</h1>
        {waiting > 0 ? (
          <p className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border border-signal bg-surface px-4 py-3">
            <span className="font-medium">{tn("moderation.waiting", waiting)}</span>
            <Link
              href="/community/moderation"
              className="text-sm font-semibold text-signal-text underline hover:no-underline"
            >
              {t("moderation.review")}
            </Link>
          </p>
        ) : null}
        {items.length === 0 ? (
          <EmptyState
            title={t("inbox.emptyTitle")}
            body={t("inbox.emptyBody")}
            action={
              <Link href="/games" className={buttonClass("secondary")}>
                {t("home.heroBrowse")}
              </Link>
            }
          />
        ) : (
          <ol className="divide-y divide-line border border-line bg-surface">
            {items.map((item) => {
              const { href, text, about } = describeNews(item);
              // Moderators stay unnamed; games come out and get cheaper by themselves, and nobody
              // gives a badge.
              const actor = "actor" in item ? item.actor : null;
              const game =
                item.kind === "release" ? item.game : item.kind === "sale" ? item.games[0] : null;
              const time =
                item.kind === "year"
                  ? `’${String(item.year).slice(2)}`
                  : item.kind === "month"
                    ? formatMonthShort(item.month, false)
                    : null;
              const badge = item.kind === "badge" ? item.badges[0] : null;
              return (
                <li
                  key={`${item.kind}-${item.id}`}
                  // The whole row is the link (its ::after); the ring shows where focus is.
                  className={`relative flex items-center gap-3 px-4 py-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-signal has-[:focus-visible]:ring-inset ${item.read ? "" : "bg-signal/10"}`}
                >
                  <span aria-hidden="true">
                    {actor ? (
                      <Avatar user={actor} size={36} />
                    ) : game ? (
                      <MiniCard game={game} />
                    ) : badge ? (
                      <span className="grid size-9 place-items-center rounded-sm bg-signal text-on-signal">
                        <BadgeArt id={badge} className="size-6" />
                      </span>
                    ) : time ? (
                      <span className="grid size-9 place-items-center bg-signal font-mono text-sm font-semibold text-on-signal">
                        {time}
                      </span>
                    ) : (
                      <span className="grid size-9 place-items-center rounded-full border border-line font-mono text-sm">
                        !
                      </span>
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    {actor || game || time || badge ? null : (
                      <p className="font-mono text-xs text-ink-muted">
                        {t("inbox.moderationFrom")}
                      </p>
                    )}
                    <Link
                      href={href}
                      className="font-medium break-words outline-none after:absolute after:inset-0 hover:text-signal-text"
                    >
                      {item.read ? null : (
                        <span className="sr-only">{t("inbox.unreadPrefix")} </span>
                      )}
                      {text}
                    </Link>
                    {about ? <p className="text-sm break-words text-ink-muted">{about}</p> : null}
                    <p className="font-mono text-xs text-ink-muted">
                      <time dateTime={item.createdAt.toISOString()}>
                        {formatRelative(item.createdAt)}
                      </time>
                    </p>
                  </div>
                  {item.read ? null : (
                    <span className="size-2 shrink-0 rounded-full bg-signal" aria-hidden="true" />
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {push === false ? (
          <p className="text-sm text-ink-muted">
            {t("push.inboxHint")}{" "}
            <Link
              href="/settings/notifications"
              className="font-semibold text-signal-text underline"
            >
              {t("push.turnOn")}
            </Link>
          </p>
        ) : null}
        {unread.length > 0 ? (
          <MarkInboxRead shown={inboxIds(unread)} action={markInboxReadAction} />
        ) : null}
      </div>
    </PageTransition>
  );
}

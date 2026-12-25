import { countModerationWork, type InboxItem, inboxIds, listInbox } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarkInboxRead } from "@/components/layout/mark-inbox-read";
import { Avatar } from "@/components/profile/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { communityAvailable } from "@/lib/community-availability";
import { describeAnswer, describeDecision } from "@/lib/decisions";
import { formatRelative } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { markInboxReadAction } from "./actions";

export const metadata: Metadata = { title: t("inbox.title"), robots: { index: false } };

const shelfPath = (shelf: { id: string; owner: string }) =>
  `/u/${encodeURIComponent(shelf.owner)}/shelves/${shelf.id}`;

/** Where a notification leads, what it says, and what it's about if that needs a line of its own. */
function describe(item: InboxItem): { href: string; text: string; about?: string } {
  if (item.kind === "report")
    return { href: `/notifications/reports/${item.id}`, text: describeAnswer(item) };
  if (item.kind === "moderation") {
    const href = `/notifications/${item.id}`;
    const decision = describeDecision(item);
    if (item.state === "decided") return { href, text: decision };
    // The one that replaced it has its own notification: that's the news.
    if (item.state === "replaced")
      return { href, text: decision, about: t("inbox.moderationReplaced") };
    return {
      href,
      text: t(item.state === "kept" ? "inbox.moderationKept" : "inbox.moderationUndone"),
      about: decision,
    };
  }
  const name = item.actor.name;
  switch (item.kind) {
    case "review_like":
      return {
        href: `/saves/${item.saveId}`,
        text: t("inbox.reviewLike", { name, title: item.game.title }),
      };
    case "review_comment":
      return {
        href: `/saves/${item.saveId}#comments`,
        text: t("inbox.reviewComment", { name, title: item.game.title }),
      };
    case "comment_reply":
      return {
        href: `/saves/${item.saveId}#comments`,
        text: t("inbox.commentReply", { name, title: item.game.title }),
      };
    case "shelf_like":
      return {
        href: shelfPath(item.shelf),
        text: t("inbox.shelfLike", { name, title: item.shelf.title }),
      };
    case "shelf_comment":
      return {
        href: `${shelfPath(item.shelf)}#comments`,
        text: t("inbox.shelfComment", { name, title: item.shelf.title }),
      };
    case "shelf_comment_reply":
      return {
        href: `${shelfPath(item.shelf)}#comments`,
        text: t("inbox.shelfCommentReply", { name, title: item.shelf.title }),
      };
    case "follow":
      return {
        href: `/u/${encodeURIComponent(item.actor.handle)}`,
        text: t("inbox.follow", { name }),
      };
    case "community_reply":
      return {
        href: `/community/${item.threadId}`,
        text: item.threadTitle
          ? t("inbox.communityReply", { name, title: item.threadTitle })
          : t("inbox.communityReplySpoiler", { name }),
      };
    case "community_accepted":
      return {
        href: `/community/${item.threadId}`,
        text: t("inbox.communityAccepted", { name }),
      };
  }
}

/** Everything that concerns the player: likes, comments, followers, replies, and what moderators decided. */
export default async function NotificationsPage() {
  if (!socialAvailable()) notFound();
  const viewer = await requireViewer("/notifications");
  const db = getDb();
  const community = communityAvailable();
  const [items, waiting] = await Promise.all([
    listInbox(db, viewer.id, { community }),
    community ? countModerationWork(db, viewer.id) : 0,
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
              const { href, text, about } = describe(item);
              // Moderators stay unnamed.
              const actor = "actor" in item ? item.actor : null;
              return (
                <li
                  key={`${item.kind}-${item.id}`}
                  // The whole row is the link (its ::after); the ring shows where focus is.
                  className={`relative flex items-center gap-3 px-4 py-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-signal has-[:focus-visible]:ring-inset ${item.read ? "" : "bg-signal/10"}`}
                >
                  <span aria-hidden="true">
                    {actor ? (
                      <Avatar user={actor} size={36} />
                    ) : (
                      <span className="grid size-9 place-items-center rounded-full border border-line font-mono text-sm">
                        !
                      </span>
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    {actor ? null : (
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
        {unread.length > 0 ? (
          <MarkInboxRead shown={inboxIds(unread)} action={markInboxReadAction} />
        ) : null}
      </div>
    </PageTransition>
  );
}

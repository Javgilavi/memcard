import { type InboxItem, inboxIds, listInbox } from "@memcard/core";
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
import { formatRelative } from "@/lib/format";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { markInboxReadAction } from "./actions";

export const metadata: Metadata = { title: t("inbox.title"), robots: { index: false } };

/** What a moderators' notice says: what was hidden, and why (the DSA's statement of reasons). */
function describeNotice(item: Extract<InboxItem, { kind: "moderation" }>) {
  const reason = t(`safety.reasons.${item.reason}`);
  if (item.subject === "profile") return t("inbox.moderationProfile", { reason });
  const what = item.subject === "shelf_comment" ? "shelfComment" : item.subject;
  return item.title
    ? t(`inbox.notice.${what}`, { title: item.title, reason })
    : t(`inbox.notice.${what}Untitled`, { reason });
}

const shelfPath = (shelf: { id: string; owner: string }) =>
  `/u/${encodeURIComponent(shelf.owner)}/shelves/${shelf.id}`;

/** Where a notification leads, and what it says. */
function describe(item: InboxItem): { href: string | null; text: string } {
  if (item.kind === "moderation") return { href: item.path, text: describeNotice(item) };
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

/** Everything that concerns the player: likes, comments, new followers and community replies. */
export default async function NotificationsPage() {
  if (!socialAvailable()) notFound();
  const viewer = await requireViewer("/notifications");
  const items = await listInbox(getDb(), viewer.id, { community: communityAvailable() });
  const unread = items.filter((item) => !item.read);

  return (
    <PageTransition>
      <div className="mx-auto max-w-2xl space-y-6">
        <h1 className="font-display text-3xl font-bold">{t("inbox.title")}</h1>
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
              const { href, text } = describe(item);
              return (
                <li
                  key={`${item.kind}-${item.id}`}
                  // The whole row is the link (its ::after); the ring shows where focus is.
                  className={`relative flex items-center gap-3 px-4 py-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-signal has-[:focus-visible]:ring-inset ${item.read ? "" : "bg-signal/10"}`}
                >
                  <span aria-hidden="true">
                    {item.kind === "moderation" ? (
                      <span className="grid size-9 place-items-center rounded-full border border-line font-mono text-sm">
                        !
                      </span>
                    ) : (
                      <Avatar user={item.actor} size={36} />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    {item.kind === "moderation" ? (
                      <p className="font-mono text-xs text-ink-muted">
                        {t("inbox.moderationFrom")}
                      </p>
                    ) : null}
                    {href ? (
                      <Link
                        href={href}
                        className="font-medium break-words outline-none after:absolute after:inset-0 hover:text-signal-text"
                      >
                        {item.read ? null : (
                          <span className="sr-only">{t("inbox.unreadPrefix")} </span>
                        )}
                        {text}
                      </Link>
                    ) : (
                      <p className="font-medium break-words">
                        {item.read ? null : (
                          <span className="sr-only">{t("inbox.unreadPrefix")} </span>
                        )}
                        {text}
                      </p>
                    )}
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

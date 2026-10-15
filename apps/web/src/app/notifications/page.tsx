import { type InboxItem, listInbox } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MarkInboxRead } from "@/components/layout/mark-inbox-read";
import { Avatar } from "@/components/profile/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClass } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { communityAvailable } from "@/lib/community-availability";
import { formatRelative } from "@/lib/format";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { markInboxReadAction } from "./actions";

export const metadata: Metadata = { title: t("inbox.title"), robots: { index: false } };

/** Where a notification leads, and what it says. */
function describe(item: InboxItem): { href: string; text: string } {
  const name = item.actor.name;
  switch (item.kind) {
    case "review_like":
      return {
        href: `/saves/${item.saveId}`,
        text: t("inbox.reviewLike", { name, title: item.game.title }),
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

/** Everything that concerns the player: likes, new followers and community replies. */
export default async function NotificationsPage() {
  if (!socialAvailable()) notFound();
  const viewer = await requireViewer("/notifications");
  const items = await listInbox(getDb(), viewer.id, { community: communityAvailable() });
  const newestUnread = items.find((item) => !item.read)?.createdAt;
  const newest = items[0]?.createdAt;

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
                  className={`relative flex items-center gap-3 px-4 py-3 ${item.read ? "" : "bg-signal/10"}`}
                >
                  <span aria-hidden="true">
                    <Avatar user={item.actor} size={36} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={href}
                      className="font-medium break-words after:absolute after:inset-0 hover:text-signal-text"
                    >
                      {text}
                    </Link>
                    <p className="font-mono text-xs text-ink-muted">
                      <time dateTime={item.createdAt.toISOString()}>
                        {formatRelative(item.createdAt)}
                      </time>
                      {item.read ? null : <span className="sr-only"> · {t("inbox.new")}</span>}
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
        {newestUnread && newest ? (
          <MarkInboxRead upTo={newest.toISOString()} action={markInboxReadAction} />
        ) : null}
      </div>
    </PageTransition>
  );
}

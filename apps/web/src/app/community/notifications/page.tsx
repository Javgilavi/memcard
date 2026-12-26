import { listCommunityNotifications } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ActionForm } from "@/components/ui/action-form";
import Link from "@/components/ui/link";
import { PageTransition } from "@/components/ui/transitions";
import { communityAvailable } from "@/lib/community-availability";
import { formatRelative } from "@/lib/format";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { markNotificationsReadAction } from "../actions";

export const metadata: Metadata = { title: t("community.notifications") };
export const dynamic = "force-dynamic";

export default async function CommunityNotificationsPage() {
  if (!communityAvailable()) notFound();
  // One inbox: where it exists, community replies are read there with everything else.
  if (socialAvailable()) redirect("/notifications");
  const viewer = await requireViewer("/community/notifications");
  const notifications = await listCommunityNotifications(getDb(), viewer.id);
  const hasUnread = notifications.some((item) => !item.readAt);
  return (
    <PageTransition>
      <div className="community-simple-page">
        <Link href="/community" className="community-back-link">
          ← {t("community.title")}
        </Link>
        <div className="community-section-heading">
          <div>
            <p className="community-overline">YOUR INBOX</p>
            <h1>{t("community.notifications")}</h1>
          </div>
          {hasUnread ? (
            <ActionForm action={markNotificationsReadAction}>
              <button className="community-quiet-button" type="submit">
                {t("community.markRead")}
              </button>
            </ActionForm>
          ) : null}
        </div>
        {notifications.length ? (
          <ol className="community-notification-list">
            {notifications.map((item) => (
              <li key={item.id} className={item.readAt ? "" : "is-unread"}>
                <span className="community-notification-icon" aria-hidden="true">
                  {item.kind === "accepted" ? "✓" : "↳"}
                </span>
                <div>
                  <Link href={`/community/${item.threadId}`}>
                    <strong>
                      {t(
                        item.kind === "accepted"
                          ? "community.notificationAccepted"
                          : "community.notificationReply",
                        { name: item.actorName },
                      )}
                    </strong>
                    <span>{item.hasSpoilers ? t("community.spoilerTitle") : item.threadTitle}</span>
                  </Link>
                  <time dateTime={item.createdAt.toISOString()}>
                    {formatRelative(item.createdAt)}
                  </time>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <div className="community-empty">
            <span aria-hidden="true">◇</span>
            <p>{t("community.notificationsEmpty")}</p>
          </div>
        )}
      </div>
    </PageTransition>
  );
}

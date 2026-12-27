import { countModerationWork, countUnread } from "@memcard/core";
import { getDb } from "@memcard/db";
import { communityAvailable } from "@/lib/community-availability";
import { BellLink } from "./bell-link";

/** The bell in the header: how many notifications are unread and, for a moderator, what waits for them. */
export async function InboxBell({ viewerId }: { viewerId: string }) {
  const db = getDb();
  const community = communityAvailable();
  const [unread, waiting] = await Promise.all([
    countUnread(db, viewerId, { community }),
    community ? countModerationWork(db, viewerId) : 0,
  ]);
  return <BellLink unread={unread} waiting={waiting} countedAt={Date.now()} />;
}

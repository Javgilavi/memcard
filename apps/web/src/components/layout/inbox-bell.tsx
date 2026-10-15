import { countUnread } from "@memcard/core";
import { getDb } from "@memcard/db";
import { communityAvailable } from "@/lib/community-availability";
import { BellLink } from "./bell-link";

/** The bell in the header, with how many notifications are unread. */
export async function InboxBell({ viewerId }: { viewerId: string }) {
  const unread = await countUnread(getDb(), viewerId, { community: communityAvailable() });
  return <BellLink unread={unread} />;
}

import { hasBlocked, isFollowing } from "@memcard/core";
import { getDb } from "@memcard/db";
import { setFollowingAction } from "@/app/u/[handle]/actions";
import Link from "@/components/ui/link";
import { Mono } from "@/components/ui/primitives";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { Avatar } from "./avatar";
import { FollowButton } from "./follow-button";
import { ProfileTabs } from "./profile-tabs";

/**
 * Whose page this is, in a line, above what people share from a profile (a shelf, a year's
 * Wrapped): whoever follows a link sees first what was shared, not its author's whole header.
 */
export async function ProfileBar({
  profile,
}: {
  profile: { id: string; handle: string; name: string; image: string | null };
}) {
  const viewer = await getViewer();
  const other = viewer && viewer.id !== profile.id ? viewer : null;
  const social = socialAvailable();
  const [following, blocked] = other
    ? await Promise.all([
        isFollowing(getDb(), other.id, profile.id),
        social ? hasBlocked(getDb(), other.id, profile.id) : false,
      ])
    : [false, false];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <Link
          href={`/u/${encodeURIComponent(profile.handle)}`}
          className="group flex min-w-0 items-center gap-3"
        >
          <span aria-hidden="true" className="shrink-0">
            <Avatar user={profile} size={40} />
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate font-semibold group-hover:text-signal-text">
              {profile.name}
            </span>
            <Mono className="block truncate">{`@${profile.handle}`}</Mono>
          </span>
        </Link>
        {other && !blocked ? (
          <FollowButton
            following={following}
            name={profile.name}
            toggle={setFollowingAction.bind(null, profile.id, profile.handle)}
          />
        ) : null}
      </div>
      <ProfileTabs handle={profile.handle} lists={social} />
    </div>
  );
}

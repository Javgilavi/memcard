import { getFollowCounts, isFollowing } from "@memcard/core";
import { getDb } from "@memcard/db";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/profile/avatar";
import { FollowButton } from "@/components/profile/follow-button";
import { buttonClass, Mono } from "@/components/ui/primitives";
import { ShareButton } from "@/components/ui/share-button";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { setFollowingAction } from "./actions";
import { loadCounts, loadProfile } from "./load";
import { ProfileTabs } from "./profile-tabs";

export default async function ProfileLayout({
  params,
  children,
}: {
  params: Promise<{ handle: string }>;
  children: React.ReactNode;
}) {
  const { handle } = await params;
  const profile = await loadProfile(handle);
  if (!profile) notFound();
  const db = getDb();
  const viewer = await getViewer();
  const [counts, network, following] = await Promise.all([
    loadCounts(profile.id),
    getFollowCounts(db, profile.id),
    viewer && viewer.id !== profile.id
      ? isFollowing(db, viewer.id, profile.id)
      : Promise.resolve(false),
  ]);
  const base = `/u/${profile.handle}`;
  const isMe = viewer?.id === profile.id;

  return (
    <div className="space-y-8">
      <header className="space-y-5 border-b border-line pb-3">
        <div className="flex flex-wrap items-center gap-5">
          <Avatar user={profile} size={88} />
          <div className="min-w-0 flex-1">
            <h1 className="text-4xl font-bold break-words">{profile.name}</h1>
            <Mono>{`@${profile.handle} · ${t("profile.joined", { date: formatDate(profile.createdAt, "short") })}`}</Mono>
            <p className="mt-1 flex gap-4 text-sm">
              <Link href={`${base}/followers`} className="hover:text-signal-text">
                <strong className="font-display">{network.followers}</strong>{" "}
                <span className="text-ink-muted">{t("profile.followers")}</span>
              </Link>
              <Link href={`${base}/following`} className="hover:text-signal-text">
                <strong className="font-display">{network.following}</strong>{" "}
                <span className="text-ink-muted">{t("profile.followingCount")}</span>
              </Link>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ShareButton
              path={`/u/${encodeURIComponent(profile.handle)}`}
              text={t("share.profileText", { name: profile.name })}
            />
            {isMe ? (
              <Link href="/settings" className={buttonClass("secondary", "px-3 py-1.5")}>
                {t("profile.editProfile")}
              </Link>
            ) : viewer ? (
              <FollowButton
                following={following}
                name={profile.name}
                toggle={setFollowingAction.bind(null, profile.id, profile.handle)}
              />
            ) : null}
          </div>
        </div>
        {profile.bio ? <p className="max-w-prose">{profile.bio}</p> : null}
        <dl className="grid grid-cols-4 gap-2 sm:max-w-lg">
          {(["saves", "finishedThisYear", "queued", "reviews"] as const).map((key) => (
            <div
              key={key}
              className="rounded-sm border border-line bg-surface/70 px-2 py-2 text-center"
            >
              <dd className="font-display text-2xl font-bold">{counts[key]}</dd>
              <dt className="font-mono text-[10px] leading-tight text-ink-muted">
                {t(`profile.counts.${key}`)}
              </dt>
            </div>
          ))}
        </dl>
        <ProfileTabs handle={profile.handle} lists={socialAvailable()} />
      </header>
      {children}
    </div>
  );
}

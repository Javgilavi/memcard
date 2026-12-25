import {
  getFollowCounts,
  getPlayingNow,
  hasBlocked,
  isCommunityModerator,
  isFollowing,
} from "@memcard/core";
import { avatarPresetFor } from "@memcard/core/avatars";
import { getDb } from "@memcard/db";
import { notFound } from "next/navigation";
import { MatchLink } from "@/components/compare/match-link";
import { recordPath } from "@/components/moderation/labels";
import { LiveDot } from "@/components/playing/live-dot";
import { Avatar } from "@/components/profile/avatar";
import { BlockButton } from "@/components/profile/block-button";
import { FollowButton } from "@/components/profile/follow-button";
import { ProfileTabs } from "@/components/profile/profile-tabs";
import Link from "@/components/ui/link";
import { buttonClass, Mono } from "@/components/ui/primitives";
import { ReportForm } from "@/components/ui/report-form";
import { ShareButton } from "@/components/ui/share-button";
import { formatDate } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import { timerAvailable } from "@/lib/play-timer";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { viewerMatches } from "@/lib/taste";
import { reportProfileAction, setBlockedAction, setFollowingAction } from "../actions";
import { loadCounts, loadProfile } from "../load";

/**
 * A profile's own pages, under its header. What people share from it (a shelf, a year's Wrapped)
 * stays outside this folder and starts with a line instead (components/profile/profile-bar.tsx).
 */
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
  const other = viewer && viewer.id !== profile.id ? viewer : null;
  const social = socialAvailable();
  const [counts, network, following, followsYou, blocked, moderator, matches, playing] =
    await Promise.all([
      loadCounts(profile.id),
      getFollowCounts(db, profile.id),
      other ? isFollowing(db, other.id, profile.id) : Promise.resolve(false),
      other ? isFollowing(db, profile.id, other.id) : Promise.resolve(false),
      // Only whether the viewer blocked them: being blocked is never shown.
      other && social ? hasBlocked(db, other.id, profile.id) : Promise.resolve(false),
      other && social ? isCommunityModerator(db, other.id) : Promise.resolve(false),
      viewerMatches([profile]),
      other && timerAvailable() ? getPlayingNow(db, profile.id, other.id) : Promise.resolve(null),
    ]);
  const base = `/u/${profile.handle}`;
  // The band behind the avatar takes its colours; an uploaded picture gets the brand's.
  const [wall, floor] = avatarPresetFor(profile.image)?.background ?? ["#1f7a74", "#145550"];
  const isMe = viewer?.id === profile.id;

  return (
    <div className="space-y-8">
      <header className="space-y-4">
        <div className="notch border border-line bg-surface">
          <div
            aria-hidden="true"
            className="profile-band h-20 sm:h-28"
            style={{ "--wall": wall, "--floor": floor } as React.CSSProperties}
          />
          <div className="space-y-4 px-4 pb-4 sm:px-6 sm:pb-6">
            <div className="flex flex-wrap items-start gap-x-3 gap-y-3 sm:gap-x-5">
              <span className="avatar-hop notch-sm -mt-12 rounded-[5px] bg-surface p-1 sm:-mt-14">
                <Avatar user={profile} size={112} className="block max-sm:size-[88px]!" />
              </span>
              {/* On phones the name goes under the avatar and the buttons; on wider screens, between them
                  (or above the buttons, before a long name has to break). */}
              <div className="order-last w-full min-w-0 sm:order-none sm:w-auto sm:flex-[1_1_14rem] sm:pt-3">
                <h1 className="text-3xl font-bold break-words sm:text-4xl">{profile.name}</h1>
                <Mono>{`@${profile.handle} · ${t("profile.joined", { date: formatDate(profile.createdAt, "short") })}`}</Mono>
                {followsYou && !blocked ? (
                  <span className="ml-2 inline-block border border-line bg-surface px-1.5 py-0.5 align-middle font-mono text-[11px] text-ink-muted">
                    {t("people.followsYou")}
                  </span>
                ) : null}
                <p className="mt-1 flex flex-wrap gap-x-4 text-sm">
                  <Link href={`${base}/followers`} className="hover:text-signal-text">
                    <strong className="font-display">{network.followers}</strong>{" "}
                    <span className="text-ink-muted">
                      {tn("profile.followers", network.followers)}
                    </span>
                  </Link>
                  <Link href={`${base}/following`} className="hover:text-signal-text">
                    <strong className="font-display">{network.following}</strong>{" "}
                    <span className="text-ink-muted">{t("profile.followingCount")}</span>
                  </Link>
                  {isMe ? (
                    <Link href="/people" className="font-semibold text-signal-text hover:underline">
                      {t("people.homeLink")}
                    </Link>
                  ) : other && !blocked ? (
                    <MatchLink handle={profile.handle} match={matches?.get(profile.id)} />
                  ) : null}
                </p>
              </div>
              <div className="ml-auto flex flex-wrap items-center gap-2 pt-3 sm:pt-4">
                <ShareButton
                  path={`/u/${encodeURIComponent(profile.handle)}`}
                  text={t("share.profileText", { name: profile.name })}
                />
                {isMe ? (
                  <Link href="/settings" className={buttonClass("secondary", "px-3 py-1.5")}>
                    {t("profile.editProfile")}
                  </Link>
                ) : other ? (
                  <>
                    {blocked ? null : (
                      <FollowButton
                        following={following}
                        name={profile.name}
                        toggle={setFollowingAction.bind(null, profile.id, profile.handle)}
                      />
                    )}
                    {social ? (
                      <BlockButton
                        blocked={blocked}
                        name={profile.name}
                        toggle={setBlockedAction.bind(null, profile.id, profile.handle)}
                      />
                    ) : null}
                  </>
                ) : null}
              </div>
            </div>
            {playing ? (
              <p className="flex items-center gap-2 text-sm font-semibold">
                <LiveDot />
                <Link href={`/games/${playing.slug}`} className="hover:text-signal-text">
                  {t("playing.friendGame", { title: playing.title })}
                </Link>
              </p>
            ) : null}
            {blocked ? (
              <p role="note" className="text-sm text-ink-muted">
                {t("safety.youBlocked")}
              </p>
            ) : null}
            {profile.bio ? <p className="max-w-prose">{profile.bio}</p> : null}
            {moderator ? (
              <Link
                href={recordPath(profile.handle)}
                className="inline-block text-sm font-semibold text-signal-text hover:underline"
              >
                {t("moderation.record")}
              </Link>
            ) : null}
            {other && social ? (
              <details className="text-sm">
                <summary className="inline-flex min-h-6 cursor-pointer items-center text-ink-muted hover:text-ink">
                  {t("safety.reportProfile")}
                </summary>
                <div className="mt-2">
                  <ReportForm
                    action={reportProfileAction.bind(null, profile.id, profile.handle)}
                    id="report-profile"
                  />
                </div>
              </details>
            ) : null}
            <dl className="grid grid-cols-4 gap-px overflow-hidden rounded-sm border border-line bg-line sm:max-w-xl">
              {(["saves", "finishedThisYear", "queued", "reviews"] as const).map((key) => (
                <div key={key} className="flex flex-col bg-surface px-1 py-2 text-center sm:px-3">
                  <dd className="font-display text-2xl font-bold">{counts[key]}</dd>
                  <dt className="order-last text-[11px] leading-tight text-ink-muted sm:text-xs">
                    {tn(`profile.counts.${key}`, counts[key])}
                  </dt>
                </div>
              ))}
            </dl>
          </div>
        </div>
        <ProfileTabs handle={profile.handle} lists={social} />
      </header>
      {children}
    </div>
  );
}

import { getFollowCounts, hasBlocked, isFollowing } from "@memcard/core";
import { getDb } from "@memcard/db";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/profile/avatar";
import { BlockButton } from "@/components/profile/block-button";
import { FollowButton } from "@/components/profile/follow-button";
import { buttonClass, Mono } from "@/components/ui/primitives";
import { ReportForm } from "@/components/ui/report-form";
import { ShareButton } from "@/components/ui/share-button";
import { formatDate } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { reportProfileAction, setBlockedAction, setFollowingAction } from "./actions";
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
  const other = viewer && viewer.id !== profile.id ? viewer : null;
  const social = socialAvailable();
  const [counts, network, following, followsYou, blocked] = await Promise.all([
    loadCounts(profile.id),
    getFollowCounts(db, profile.id),
    other ? isFollowing(db, other.id, profile.id) : Promise.resolve(false),
    other ? isFollowing(db, profile.id, other.id) : Promise.resolve(false),
    // Only whether the viewer blocked them: being blocked is never shown.
    other && social ? hasBlocked(db, other.id, profile.id) : Promise.resolve(false),
  ]);
  const base = `/u/${profile.handle}`;
  const isMe = viewer?.id === profile.id;

  return (
    <div className="space-y-8">
      <header className="space-y-5 border-b border-line pb-3">
        <div className="flex flex-wrap items-center gap-5">
          <Avatar user={profile} size={88} />
          {/* A real basis, so on phones the buttons wrap below instead of squeezing the name. */}
          <div className="min-w-0 flex-[1_1_12rem]">
            <h1 className="text-4xl font-bold break-words">{profile.name}</h1>
            <Mono>{`@${profile.handle} · ${t("profile.joined", { date: formatDate(profile.createdAt, "short") })}`}</Mono>
            {followsYou && !blocked ? (
              <span className="ml-2 inline-block border border-line bg-surface px-1.5 py-0.5 align-middle font-mono text-[11px] text-ink-muted">
                {t("people.followsYou")}
              </span>
            ) : null}
            <p className="mt-1 flex gap-4 text-sm">
              <Link href={`${base}/followers`} className="hover:text-signal-text">
                <strong className="font-display">{network.followers}</strong>{" "}
                <span className="text-ink-muted">{tn("profile.followers", network.followers)}</span>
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
              <>
                <Link href="/people" className={buttonClass("secondary", "px-3 py-1.5")}>
                  {t("people.homeLink")}
                </Link>
                <Link href="/settings" className={buttonClass("secondary", "px-3 py-1.5")}>
                  {t("profile.editProfile")}
                </Link>
              </>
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
        {blocked ? (
          <p role="note" className="text-sm text-ink-muted">
            {t("safety.youBlocked")}
          </p>
        ) : null}
        {profile.bio ? <p className="max-w-prose">{profile.bio}</p> : null}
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
        <dl className="grid grid-cols-4 gap-2 sm:max-w-lg">
          {(["saves", "finishedThisYear", "queued", "reviews"] as const).map((key) => (
            <div
              key={key}
              className="rounded-sm border border-line bg-surface/70 px-2 py-2 text-center"
            >
              <dd className="font-display text-2xl font-bold">{counts[key]}</dd>
              <dt className="font-mono text-[10px] leading-tight text-ink-muted">
                {tn(`profile.counts.${key}`, counts[key])}
              </dt>
            </div>
          ))}
        </dl>
        <ProfileTabs handle={profile.handle} lists={social} />
      </header>
      {children}
    </div>
  );
}

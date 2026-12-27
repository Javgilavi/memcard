import {
  getBadges,
  getPlayActivity,
  getPlayerToday,
  listByStatus,
  listCommunityThreads,
  listConnectedAccounts,
  listDiary,
  listPlaySessions,
  listYearGoals,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata, ResolvingMetadata } from "next";
import { notFound } from "next/navigation";
import { rememberTimeZoneAction } from "@/app/settings/connections-actions";
import { ThreadCard } from "@/components/community/thread-card";
import { EAGER_IN_ROW, GameCard } from "@/components/game/game-card";
import { GoalInvite } from "@/components/goals/goal-invite";
import { GoalStrip } from "@/components/goals/goal-strip";
import { BadgeTile } from "@/components/profile/badge-tile";
import { DiaryList } from "@/components/profile/diary-list";
import { activityStart, PlayActivity } from "@/components/profile/play-activity";
import { SessionList } from "@/components/profile/session-list";
import { TimeZoneSync } from "@/components/profile/time-zone-sync";
import { CardScroller } from "@/components/ui/card-scroller";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass, SectionTitle } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { communityAvailable } from "@/lib/community-availability";
import { feedLink } from "@/lib/feeds";
import { formatDate } from "@/lib/format";
import { goalPath, goalYearToSet } from "@/lib/goals";
import { t } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { refreshAccountsAfter } from "@/lib/refresh-accounts";
import { getViewer } from "@/lib/session";
import { openGraphBase } from "@/lib/site";
import { socialAvailable } from "@/lib/social-availability";
import { truncate } from "@/lib/text";
import { loadCounts, loadProfile } from "../load";

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata(
  { params }: Props,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const profile = await loadProfile((await params).handle);
  if (!profile) return MISSING;
  const counts = await loadCounts(profile.id);
  const title = `${profile.name} (@${profile.handle})`;
  const description = profile.bio
    ? truncate(profile.bio, 200)
    : t("share.profileDescription", {
        name: profile.name,
        handle: profile.handle,
        saves: counts.saves,
        reviews: counts.reviews,
      });
  const path = `/u/${encodeURIComponent(profile.handle)}`;
  // The card is a folder up (../opengraph-image.tsx), and what this returns replaces what's there.
  const images = (await parent).openGraph?.images;
  return {
    title,
    description,
    alternates: {
      canonical: path,
      ...feedLink(profile.handle, t("diary.title", { name: profile.name })),
    },
    openGraph: { ...openGraphBase, type: "profile", title, description, url: path, images },
  };
}

export default async function ProfilePage({ params }: Props) {
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const today = await getPlayerToday(getDb(), profile.id);
  // Until tomorrow: sessions typed by hand go by the day where they were typed.
  const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
  const [activity, sessions, accounts, recent, viewer, discussions, badges, playing, goals] =
    await Promise.all([
      getPlayActivity(getDb(), profile.id, activityStart(today), tomorrow),
      getViewer().then((viewer) =>
        listPlaySessions(getDb(), profile.id, { viewerId: viewer?.id, limit: 5 }),
      ),
      getViewer().then((viewer) =>
        viewer?.id === profile.id ? listConnectedAccounts(getDb(), profile.id) : [],
      ),
      listDiary(getDb(), profile.id, { limit: 8, safety: socialAvailable() }),
      getViewer(),
      communityAvailable()
        ? getViewer().then((viewer) =>
            listCommunityThreads(getDb(), { authorId: profile.id, limit: 4, viewerId: viewer?.id }),
          )
        : Promise.resolve(null),
      getBadges(getDb(), profile.id),
      listByStatus(getDb(), profile.id, "playing", { limit: 12 }),
      socialAvailable() ? listYearGoals(getDb(), profile.id) : Promise.resolve([]),
    ]);
  const earned = badges.filter((b) => b.earned);
  const slots = [1, 2, 3, 4].map((position) => profile.slots.find((s) => s.position === position));
  const isMe = viewer?.id === profile.id;
  if (isMe && accounts.length > 0) refreshAccountsAfter(profile.id);
  const steam = accounts.some((a) => a.provider === "steam");
  const diary = `/u/${encodeURIComponent(profile.handle)}/diary`;
  // This year's goal and, once it's set, the next one's.
  const openGoals = goals.filter(({ year }) => year >= Number(today.slice(0, 4))).reverse();
  const goalYear = goalYearToSet(today);
  const inviteToGoal = isMe && socialAvailable() && !goals.some(({ year }) => year === goalYear);

  return (
    <PageTransition>
      <div className="space-y-10">
        {isMe && accounts[0] ? (
          <TimeZoneSync known={accounts.map((a) => a.timeZone)} remember={rememberTimeZoneAction} />
        ) : null}
        {openGoals.length > 0 || inviteToGoal ? (
          <div className="space-y-3">
            {openGoals.map((goal) => (
              <GoalStrip key={goal.year} goal={goal} handle={profile.handle} />
            ))}
            {inviteToGoal ? (
              <GoalInvite year={goalYear} href={goalPath(profile.handle, goalYear)} />
            ) : null}
          </div>
        ) : null}
        <div className={playing.length > 0 ? "grid gap-10 lg:grid-cols-[3fr_2fr]" : ""}>
          <section>
            <SectionTitle
              action={
                isMe ? (
                  <Link
                    href="/settings#slots"
                    className="text-sm font-semibold text-signal-text hover:underline"
                  >
                    {t("profile.editSlots")}
                  </Link>
                ) : null
              }
            >
              {t("profile.slots")}
            </SectionTitle>
            {profile.slots.length === 0 ? (
              <EmptyState
                title={t("profile.slotsEmpty")}
                body={isMe ? t("profile.slotsEmptyMine") : undefined}
              />
            ) : (
              <ol className="appear grid grid-cols-2 gap-4 sm:grid-cols-4">
                {slots.map((slot, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: slots are fixed positions
                  <li key={i}>
                    {slot ? (
                      <GameCard game={slot} size="fill" eager />
                    ) : (
                      <div className="notch aspect-[3/4] border-2 border-dashed border-line" />
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>
          {playing.length > 0 ? (
            <section className="min-w-0">
              <SectionTitle
                action={
                  <Link
                    href={`/u/${encodeURIComponent(profile.handle)}/queue?status=playing`}
                    className="text-sm font-semibold text-signal-text hover:underline"
                  >
                    {t("home.seeAll")} →
                  </Link>
                }
              >
                {t("profile.playingNow")}
              </SectionTitle>
              <CardScroller className="appear">
                {playing.map((game, i) => (
                  <li key={game.id} className="w-32 shrink-0 sm:w-36">
                    <GameCard game={game} eager={i < EAGER_IN_ROW} />
                    <span className="mt-1.5 block font-mono text-[11px] text-ink-muted">
                      {t("profile.playingSince", { date: formatDate(game.since, "short") })}
                    </span>
                  </li>
                ))}
              </CardScroller>
            </section>
          ) : null}
        </div>
        {activity.length > 0 || sessions.length > 0 ? (
          <div className="grid gap-10 lg:grid-cols-2">
            <section>
              <SectionTitle>{t("activity.title")}</SectionTitle>
              <PlayActivity days={[...activity]} today={today} handle={profile.handle} />
              {isMe && !steam ? <ConnectSteam /> : null}
            </section>
            <section className="min-w-0">
              <SectionTitle
                action={
                  <Link
                    href={`${diary}?view=sessions`}
                    className="text-sm font-semibold text-signal-text hover:underline"
                  >
                    {t("home.seeAll")} →
                  </Link>
                }
              >
                {t("sessions.title")}
              </SectionTitle>
              <SessionList sessions={sessions} today={today} />
            </section>
          </div>
        ) : isMe && !steam ? (
          <ConnectSteam />
        ) : null}
        {earned.length > 0 || isMe ? (
          <section>
            <SectionTitle
              action={
                <Link
                  href={`/u/${encodeURIComponent(profile.handle)}/badges`}
                  className="text-sm font-semibold text-signal-text hover:underline"
                >
                  {t("badges.all")}
                </Link>
              }
            >
              {t("badges.section", { count: earned.length })}
            </SectionTitle>
            {earned.length === 0 ? (
              <p className="text-ink-muted">{t("badges.noneMine")}</p>
            ) : (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {earned.map((badge) => (
                  <li key={badge.id}>
                    <BadgeTile badge={badge} compact />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
        {discussions?.threads.length ? (
          <section>
            <SectionTitle
              action={
                <Link
                  href={`/community?author=${encodeURIComponent(profile.handle)}`}
                  className="text-sm font-semibold text-signal-text hover:underline"
                >
                  {t("community.title")}
                </Link>
              }
            >
              {t("community.title")}
            </SectionTitle>
            <div className="community-thread-list">
              {discussions.threads.map((thread) => (
                <ThreadCard key={thread.id} thread={thread} />
              ))}
            </div>
          </section>
        ) : null}
        <section>
          <SectionTitle>{t("profile.recent")}</SectionTitle>
          {recent.length === 0 ? (
            <EmptyState
              title={t("diary.empty")}
              body={isMe ? t("diary.emptyMine") : undefined}
              action={
                isMe ? (
                  <Link href="/games" className={buttonClass("secondary")}>
                    {t("home.heroBrowse")}
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <DiaryList handle={profile.handle} entries={recent} emptyLabel={t("diary.empty")} />
          )}
        </section>
      </div>
    </PageTransition>
  );
}

/** On your own profile, until Steam is connected: sessions don't have to be typed in. */
function ConnectSteam() {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border border-dashed border-line p-4">
      <div className="min-w-0 flex-[1_1_16rem]">
        <p className="font-semibold">{t("activity.connectTitle")}</p>
        <p className="text-sm text-ink-muted">{t("activity.connectBody")}</p>
      </div>
      <Link href="/settings/connections" className={buttonClass("secondary", "px-3 py-1.5")}>
        {t("activity.connectAction")}
      </Link>
    </div>
  );
}

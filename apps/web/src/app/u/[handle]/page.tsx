import { getBadges, listByStatus, listCommunityThreads, listDiary } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ThreadCard } from "@/components/community/thread-card";
import { GameCard } from "@/components/game/game-card";
import { BadgeTile } from "@/components/profile/badge-tile";
import { DiaryList } from "@/components/profile/diary-list";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClass, SectionTitle } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { communityAvailable } from "@/lib/community-availability";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { openGraphBase } from "@/lib/site";
import { socialAvailable } from "@/lib/social-availability";
import { truncate } from "@/lib/text";
import { loadCounts, loadProfile } from "./load";

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await loadProfile((await params).handle);
  if (!profile) return {};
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
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { ...openGraphBase, type: "profile", title, description, url: path },
  };
}

export default async function ProfilePage({ params }: Props) {
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const [recent, viewer, discussions, badges, playing] = await Promise.all([
    listDiary(getDb(), profile.id, { limit: 8, safety: socialAvailable() }),
    getViewer(),
    communityAvailable()
      ? getViewer().then((viewer) =>
          listCommunityThreads(getDb(), { authorId: profile.id, limit: 4, viewerId: viewer?.id }),
        )
      : Promise.resolve(null),
    getBadges(getDb(), profile.id),
    listByStatus(getDb(), profile.id, "playing", { limit: 12 }),
  ]);
  const earned = badges.filter((b) => b.earned);
  const slots = [1, 2, 3, 4].map((position) => profile.slots.find((s) => s.position === position));
  const isMe = viewer?.id === profile.id;

  return (
    <PageTransition>
      <div className="space-y-10">
        {playing.length > 0 ? (
          <section>
            <SectionTitle
              action={
                <Link
                  href={`/u/${encodeURIComponent(profile.handle)}/queue?status=playing`}
                  className="text-sm font-semibold text-signal-text hover:underline"
                >
                  {t("home.seeAll")}
                </Link>
              }
            >
              {t("profile.playingNow")}
            </SectionTitle>
            <ul className="flex gap-4 overflow-x-auto pb-2">
              {playing.map((game, i) => (
                <li key={game.id} className="w-32 shrink-0 sm:w-36">
                  <GameCard game={game} eager={i < 6} />
                  <span className="mt-1.5 block font-mono text-[11px] text-ink-muted">
                    {t("profile.playingSince", { date: formatDate(game.since, "short") })}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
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
            <ol className="grid grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-6">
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
            <DiaryList entries={recent} emptyLabel={t("diary.empty")} />
          )}
        </section>
      </div>
    </PageTransition>
  );
}

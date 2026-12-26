import {
  compareTastes,
  hasBlocked,
  listFriendMatches,
  listPlayedTogether,
  listToCompareOn,
  MATCH_FROM,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { MatchBlocks } from "@/components/compare/match-blocks";
import { RateToCompare } from "@/components/compare/rate-to-compare";
import { TasteRows } from "@/components/compare/taste-rows";
import { Versus } from "@/components/compare/versus";
import { GameCard } from "@/components/game/game-card";
import { GameRow } from "@/components/game/game-row";
import { RateNudge } from "@/components/game/rate-nudge";
import { Avatar } from "@/components/profile/avatar";
import { ProfileBar } from "@/components/profile/profile-bar";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass, SectionTitle } from "@/components/ui/primitives";
import { ShareButton } from "@/components/ui/share-button";
import { PageTransition } from "@/components/ui/transitions";
import { type MessageKey, t, tn } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { getViewer, type Viewer } from "@/lib/session";
import { openGraphBase } from "@/lib/site";
import { socialAvailable } from "@/lib/social-availability";
import { countViewerToRate } from "@/lib/to-rate";
import { togetherPath } from "@/lib/together";
import { loadFavourites, loadProfile } from "../load";

type Props = { params: Promise<{ handle: string }> };
type Profile = NonNullable<Awaited<ReturnType<typeof loadProfile>>>;

const pathOf = (handle: string) => `/u/${encodeURIComponent(handle)}/compare`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await loadProfile((await params).handle);
  if (!profile) return MISSING;
  const title = t("compare.metaTitle", { name: profile.name });
  const description = t("compare.metaDescription");
  return {
    title,
    description,
    // Each player sees a page of their own.
    robots: { index: false },
    openGraph: { ...openGraphBase, title, description, url: pathOf(profile.handle) },
  };
}

/** What a percentage means, from the closest tastes down. */
const VERDICTS: [number, MessageKey][] = [
  [90, "compare.verdict.same"],
  [75, "compare.verdict.close"],
  [60, "compare.verdict.mostly"],
  [40, "compare.verdict.half"],
  [0, "compare.verdict.opposite"],
];

/**
 * The viewer's taste next to this player's. On their own page, next to everyone they follow; a
 * visitor who was sent the link is told what it is and invited to join.
 */
export default async function ComparePage({ params }: Props) {
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const viewer = await getViewer();
  return (
    <PageTransition>
      <article className="space-y-8 sm:space-y-10">
        <ProfileBar profile={profile} />
        {!viewer ? (
          <Invitation profile={profile} />
        ) : viewer.id === profile.id ? (
          <Friends viewer={viewer} />
        ) : (
          <Comparison profile={profile} viewer={viewer} />
        )}
      </article>
    </PageTransition>
  );
}

async function Comparison({ profile, viewer }: { profile: Profile; viewer: Viewer }) {
  const db = getDb();
  const safety = socialAvailable();
  if (safety && (await hasBlocked(db, viewer.id, profile.id)))
    redirect(`/u/${encodeURIComponent(profile.handle)}`);
  const [taste, toRate, together] = await Promise.all([
    compareTastes(db, viewer.id, profile.id, { safety }),
    countViewerToRate(viewer.id),
    // Previews don't have the names (migration 0039).
    safety ? listPlayedTogether(db, viewer.id, profile.id) : [],
  ]);
  const { percent, shared, played } = taste;
  const missing = MATCH_FROM - shared;
  const toCompareOn = percent === null ? await listToCompareOn(db, viewer.id, profile.id) : [];
  // Some players haven't rated enough for anybody to match them yet.
  const reachable = toCompareOn.length >= missing;
  const { name } = profile;
  return (
    <>
      <Versus
        title={t("compare.title", { name })}
        player={profile}
        viewer={viewer}
        percent={percent}
      >
        {percent === null ? (
          <p className="max-w-md">
            {reachable
              ? tn("compare.missing", missing, { name })
              : t("compare.notEnough", { name })}
          </p>
        ) : (
          <>
            <div>
              <p className="text-lg font-semibold">
                {t(VERDICTS.find(([from]) => percent >= from)?.[1] ?? "compare.verdict.opposite")}
              </p>
              <p className="mt-1 text-sm text-ink-muted">
                {t("compare.basis", { count: shared })}
                {played > shared ? ` ${t("compare.played", { count: played })}` : ""}
              </p>
            </div>
            <ShareButton
              path={pathOf(viewer.handle)}
              text={t("compare.shareText", { name, percent })}
            />
          </>
        )}
        <Link
          href={togetherPath([profile.handle])}
          className="inline-flex min-h-6 items-center text-sm font-semibold text-signal-text hover:underline"
        >
          {t("together.title")} →
        </Link>
      </Versus>

      {together.length > 0 ? (
        <GameRow title={t("compare.together")}>
          {together.map((game) => (
            <li key={game.id} className="w-32 shrink-0 snap-start sm:w-36">
              <GameCard game={game} />
            </li>
          ))}
        </GameRow>
      ) : null}

      {percent === null && reachable ? (
        <section>
          <SectionTitle>{t("compare.rateTitle")}</SectionTitle>
          <p className="text-ink-muted">{t("compare.rateBody", { name })}</p>
          <RateToCompare
            games={toCompareOn}
            handle={viewer.handle}
            shared={shared}
            needed={MATCH_FROM}
          />
        </section>
      ) : null}

      <TasteRows taste={taste} player={profile} viewer={viewer} />
      {percent === null ? null : <RateNudge count={toRate} />}
    </>
  );
}

/** Everyone the player follows, the closest taste first, and their own link to send around. */
async function Friends({ viewer }: { viewer: Viewer }) {
  const [friends, toRate] = await Promise.all([
    listFriendMatches(getDb(), viewer.id, { safety: socialAvailable() }),
    countViewerToRate(viewer.id),
  ]);
  return (
    <>
      <header className="notch flex flex-wrap items-center justify-between gap-4 border border-line bg-surface px-5 py-6 sm:px-8">
        <div className="max-w-prose">
          <p className="font-mono text-xs tracking-widest text-signal-text uppercase">
            {t("compare.kicker")}
          </p>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{t("compare.mineTitle")}</h1>
          <p className="mt-2 text-ink-muted">{t("compare.mineBody")}</p>
        </div>
        <ShareButton
          path={pathOf(viewer.handle)}
          text={t("compare.inviteText")}
          label={t("compare.invite")}
        />
      </header>
      {friends.length === 0 ? (
        <EmptyState
          title={t("compare.mineEmpty")}
          action={
            <Link href="/people" className={buttonClass("primary")}>
              {t("people.homeLink")}
            </Link>
          }
        />
      ) : (
        <ol className="grid gap-3 sm:grid-cols-2">
          {friends.map(({ person, match }) => (
            <li key={person.id}>
              <Link
                href={pathOf(person.handle)}
                className="flex h-full items-center gap-3 border border-line bg-surface/80 p-3 transition hover:-translate-y-0.5 hover:border-ink-muted/50"
              >
                <Avatar user={person} size={44} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display font-bold">{person.name}</span>
                  {match.percent === null ? (
                    <span className="block text-sm text-ink-muted">
                      {t("compare.progress", { done: match.shared, needed: MATCH_FROM })}
                    </span>
                  ) : (
                    <MatchBlocks percent={match.percent} size="sm" />
                  )}
                </span>
                <strong className="font-display text-2xl text-signal-text tabular-nums">
                  {match.percent === null ? "?" : t("compare.percent", { percent: match.percent })}
                </strong>
              </Link>
            </li>
          ))}
        </ol>
      )}
      <RateNudge count={toRate} />
    </>
  );
}

/** For visitors who were sent the link. */
async function Invitation({ profile }: { profile: Profile }) {
  const { name } = profile;
  const favourites = await loadFavourites(profile);
  return (
    <>
      <Versus
        title={t("compare.metaTitle", { name })}
        player={profile}
        viewer={null}
        percent={null}
      >
        <p className="max-w-md">{t("compare.visitorBody")}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            href={`/sign-up?next=${encodeURIComponent(pathOf(profile.handle))}`}
            className={buttonClass("primary")}
          >
            {t("home.pitchCta")}
          </Link>
          <Link
            href={`/sign-in?next=${encodeURIComponent(pathOf(profile.handle))}`}
            className={buttonClass("secondary")}
          >
            {t("home.pitchSignIn")}
          </Link>
        </div>
      </Versus>
      {favourites.length > 0 ? (
        <section>
          <SectionTitle>{t("compare.favourites", { name })}</SectionTitle>
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {favourites.map((game) => (
              <li key={game.id}>
                <GameCard game={game} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

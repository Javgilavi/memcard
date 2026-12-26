import {
  friendsPlaying,
  getDiscordChannel,
  listConnectedAccounts,
  type PersonSuggestion,
  searchPeople,
  suggestPeople,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { FriendsPlaying } from "@/components/people/friends-playing";
import { PersonCard } from "@/components/people/person-card";
import { SteamFriends } from "@/components/people/steam-friends";
import { FollowButton } from "@/components/profile/follow-button";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass, SectionTitle } from "@/components/ui/primitives";
import { QrCode } from "@/components/ui/qr-code";
import { ShareButton } from "@/components/ui/share-button";
import { PageTransition } from "@/components/ui/transitions";
import { discordAvailable } from "@/lib/discord";
import { t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { viewerMatches } from "@/lib/taste";
import { followPersonAction } from "./actions";

export const metadata: Metadata = {
  title: t("people.title"),
  description: t("people.lead"),
  alternates: { canonical: "/people" },
};

function reasonFor(person: PersonSuggestion) {
  if (person.followsYou) return t("people.followsYou");
  if (person.mutual === 1) return t("people.mutualOne");
  if (person.mutual > 1) return t("people.mutualMany", { count: person.mutual });
  if (person.shared === 1) return t("people.sharedOne");
  if (person.shared > 1) return t("people.sharedMany", { count: person.shared });
  return undefined;
}

export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q = "" } = firstValues(await searchParams);
  const query = q.trim().slice(0, 60);
  const db = getDb();
  const viewer = await getViewer();
  const safety = socialAvailable();
  const offerDiscord = viewer && discordAvailable();
  const [found, playing, suggested, accounts, discord] = await Promise.all([
    query ? searchPeople(db, query, { viewerId: viewer?.id, safety }) : Promise.resolve([]),
    viewer ? friendsPlaying(db, viewer.id, { limit: 24, safety }) : Promise.resolve([]),
    viewer ? suggestPeople(db, viewer.id, { limit: 12, safety }) : Promise.resolve([]),
    viewer && safety ? listConnectedAccounts(db, viewer.id) : Promise.resolve([]),
    offerDiscord ? getDiscordChannel(db, viewer.id) : null,
  ]);
  const steam = accounts.find((account) => account.provider === "steam");
  const matches = await viewerMatches([...found, ...suggested]);
  const followButton = (person: { id: string; name: string; following: boolean }) =>
    viewer ? (
      <FollowButton
        following={person.following}
        name={person.name}
        toggle={followPersonAction.bind(null, person.id)}
      />
    ) : null;

  return (
    <PageTransition>
      <div className="space-y-9 sm:space-y-12">
        <header className="space-y-4">
          <div>
            <h1 className="text-3xl font-bold">{t("people.title")}</h1>
            <p className="mt-2 max-w-2xl text-ink-muted">{t("people.lead")}</p>
          </div>
          <search className="block max-w-xl">
            <form action="/people" className="flex gap-2">
              <label htmlFor="people-search" className="sr-only">
                {t("people.searchLabel")}
              </label>
              <input
                id="people-search"
                name="q"
                type="search"
                defaultValue={query}
                maxLength={60}
                autoComplete="off"
                placeholder={t("people.searchPlaceholder")}
                className="min-h-11 min-w-0 flex-1 border border-line bg-surface px-3 text-ink placeholder:text-ink-muted focus:border-ink-muted"
              />
              <button type="submit" className={buttonClass("primary")}>
                {t("people.searchButton")}
              </button>
            </form>
          </search>
        </header>

        {query ? (
          <section aria-labelledby="people-results">
            <SectionTitle>
              <span id="people-results">{t("people.results", { query })}</span>
            </SectionTitle>
            {found.length === 0 ? (
              <EmptyState
                title={t("people.noResults", { query })}
                body={t("people.noResultsHint")}
              />
            ) : (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {found.map((person) => (
                  <li key={person.id}>
                    <PersonCard
                      person={person}
                      match={matches?.get(person.id)}
                      action={followButton(person)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

        {viewer ? (
          <>
            <section className="notch flex flex-col gap-4 border border-line bg-surface/90 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div>
                <h2 className="text-xl font-bold">{t("people.inviteTitle")}</h2>
                <p className="mt-1 max-w-xl text-ink-muted">{t("people.inviteBody")}</p>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-semibold text-signal-text">
                    {t("people.code")}
                  </summary>
                  <figure className="mt-3 space-y-2">
                    <QrCode path={`/u/${viewer.handle}`} label={t("people.codeLabel")} />
                    <figcaption className="text-sm text-ink-muted">
                      {t("people.codeHow")}
                    </figcaption>
                  </figure>
                </details>
                {offerDiscord && !discord ? (
                  <p className="mt-2 text-sm">
                    <Link
                      href="/settings/connections#discord"
                      className="font-semibold text-signal-text hover:underline"
                    >
                      {t("people.inviteDiscord")}
                    </Link>
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 flex-wrap gap-3">
                <ShareButton
                  path={`/u/${viewer.handle}`}
                  text={t("people.inviteText")}
                  label={t("people.inviteButton")}
                />
                <Link href={`/u/${viewer.handle}/following`} className={buttonClass("secondary")}>
                  {t("people.yourFollowing")}
                </Link>
                <Link href={`/u/${viewer.handle}/compare`} className={buttonClass("secondary")}>
                  {t("compare.kicker")}
                </Link>
              </div>
            </section>

            {safety ? (
              <section id="steam-friends">
                <SectionTitle>{t("people.steamTitle")}</SectionTitle>
                {steam ? (
                  <SteamFriends handle={viewer.handle} findable={steam.findable} />
                ) : (
                  <p className="text-ink-muted">
                    {t("people.steamConnectBody")}{" "}
                    <Link
                      href="/settings/connections"
                      className="font-semibold text-signal-text hover:underline"
                    >
                      {t("people.steamConnect")}
                    </Link>
                  </p>
                )}
              </section>
            ) : null}

            <section>
              <SectionTitle
                action={
                  <Link
                    href="/together"
                    className="text-sm font-semibold text-signal-text hover:underline"
                  >
                    {t("together.link")} →
                  </Link>
                }
              >
                {t("people.playingTitle")}
              </SectionTitle>
              {playing.length === 0 ? (
                <p className="text-ink-muted">{t("people.playingEmpty")}</p>
              ) : (
                <FriendsPlaying rows={playing} />
              )}
            </section>

            <section>
              <SectionTitle>{t("people.suggestedTitle")}</SectionTitle>
              {suggested.length === 0 ? (
                <p className="text-ink-muted">{t("people.suggestedEmpty")}</p>
              ) : (
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {suggested.map((person) => (
                    <li key={person.id}>
                      <PersonCard
                        person={person}
                        reason={reasonFor(person)}
                        match={matches?.get(person.id)}
                        action={followButton(person)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        ) : (
          <EmptyState
            title={t("people.signedOutTitle")}
            body={t("people.signedOutBody")}
            action={
              <Link href="/sign-up?next=/people" className={buttonClass("primary")}>
                {t("home.heroCta")}
              </Link>
            }
          />
        )}
      </div>
    </PageTransition>
  );
}

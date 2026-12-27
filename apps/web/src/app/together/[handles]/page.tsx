import {
  countGamesToPlay,
  type GameTogether,
  isWayToPlay,
  listCompanions,
  listGamesTogether,
  listNewToAll,
  MAX_COMPANIONS,
  type PersonBrief,
  WAYS_TO_PLAY,
  type WayToPlay,
  whoFollows,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { GameCard } from "@/components/game/game-card";
import { GameRow } from "@/components/game/game-row";
import { SuggestedGame } from "@/components/game/suggested-game";
import { Avatar } from "@/components/profile/avatar";
import { AddYourGames } from "@/components/together/add-your-games";
import { GameTogetherCard } from "@/components/together/game-together";
import { Party } from "@/components/together/party";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass, SectionTitle } from "@/components/ui/primitives";
import { ShareButton } from "@/components/ui/share-button";
import { TabNav } from "@/components/ui/tab-nav";
import { PageTransition } from "@/components/ui/transitions";
import { browsePage } from "@/lib/catalogue-cache";
import { t } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { namesOf } from "@/lib/names";
import { firstValues } from "@/lib/search-params";
import { getViewer, type Viewer } from "@/lib/session";
import { openGraphBase } from "@/lib/site";
import { socialAvailable } from "@/lib/social-availability";
import { loadParty, togetherPath } from "@/lib/together";

type Props = {
  params: Promise<{ handles: string }>;
  searchParams: Promise<{ how?: string }>;
};

const handlesOf = (people: PersonBrief[]) => people.map(({ handle }) => handle);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const viewer = await getViewer();
  const people = await loadParty((await params).handles, viewer?.id ?? null);
  if (people.length === 0) return MISSING;
  const title = t("together.visitorTitle", { names: namesOf(people) });
  const description = t("together.description");
  const url = togetherPath(handlesOf(people));
  return {
    title,
    description,
    // Everyone in the group sees a page of their own.
    robots: { index: false },
    openGraph: { ...openGraphBase, title, description, url },
  };
}

const cards =
  "grid grid-cols-2 gap-x-4 gap-y-6 min-[420px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6";

/**
 * The games the reader could play with the players in the address; a visitor who was sent it is told
 * what it is and invited to join.
 */
export default async function TogetherPage({ params, searchParams }: Props) {
  const viewer = await getViewer();
  const people = await loadParty((await params).handles, viewer?.id ?? null);
  const { how } = firstValues(await searchParams);
  if (people.length === 0) {
    // Their own link, or nobody by those names.
    if (viewer) redirect("/together");
    notFound();
  }
  return (
    <PageTransition>
      <div className="space-y-8 sm:space-y-10">
        {viewer ? (
          <Group viewer={viewer} people={people} how={isWayToPlay(how) ? how : undefined} />
        ) : (
          <Invitation people={people} />
        )}
      </div>
    </PageTransition>
  );
}

async function Group({
  viewer,
  people,
  how,
}: {
  viewer: Viewer;
  people: PersonBrief[];
  how?: WayToPlay;
}) {
  const db = getDb();
  const safety = socialAvailable();
  const others = people.map(({ id }) => id);
  const everyone = [viewer.id, ...others];
  const listIdeas = async () => {
    const { games } = await browsePage({ sort: "popular", tag: how ?? "co-op", limit: 60 });
    const ids = games.map(({ id }) => id);
    const fresh = await listNewToAll(db, viewer.id, others, ids, { safety });
    return games.filter(({ id }) => fresh.has(id)).slice(0, 12);
  };
  const [{ all, almost }, companions, counts, ideas, followers] = await Promise.all([
    listGamesTogether(db, everyone, { way: how }),
    listCompanions(db, viewer.id, { safety }),
    countGamesToPlay(db, everyone),
    listIdeas(),
    safety ? whoFollows(db, viewer.id, others) : undefined,
  ]);
  const two = people.length === 1;
  const handles = handlesOf(people);
  const withoutGames = people.filter(({ id }) => !counts.get(id));
  const isNew = !counts.get(viewer.id);
  const list = Date.now();
  const section = (title: string, rows: GameTogether[], eager = 0) =>
    rows.length > 0 ? (
      <section>
        <SectionTitle>{title}</SectionTitle>
        <ul className={cards}>
          {rows.map((row, i) => (
            <GameTogetherCard
              key={row.game.id}
              row={row}
              viewerId={viewer.id}
              people={people}
              followers={followers}
              eager={i < eager}
            />
          ))}
        </ul>
      </section>
    ) : null;

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="font-mono text-xs tracking-widest text-signal-text uppercase">
            {t("together.link")}
          </p>
          <h1 className="mt-1 text-3xl font-bold text-balance break-words sm:text-4xl">
            {t("together.heading", { names: namesOf(people, { withYou: true }) })}
          </h1>
        </div>
        <ShareButton
          path={togetherPath([viewer.handle, ...handles], how)}
          text={t("together.sendText")}
          label={t("together.send")}
        />
      </header>

      <div className="space-y-4">
        <section aria-label={t("together.who")}>
          <Party
            viewer={viewer}
            people={people}
            companions={companions}
            how={how}
            full={people.length === MAX_COMPANIONS}
          />
        </section>
        {withoutGames.length > 0 ? (
          <p className="text-sm text-ink-muted">
            {t(withoutGames.length === 1 ? "together.noGames" : "together.noGamesMany", {
              names: namesOf(withoutGames),
            })}
          </p>
        ) : null}
        <TabNav
          label={t("together.how")}
          variant="pill"
          items={[
            { href: togetherPath(handles), label: t("together.anyWay"), active: !how },
            ...WAYS_TO_PLAY.map((way) => ({
              href: togetherPath(handles, way),
              label: t(`together.way.${way}`),
              active: way === how,
            })),
          ]}
        />
      </div>

      {isNew ? (
        <AddYourGames />
      ) : all.length === 0 ? (
        <EmptyState
          title={t(two ? "together.noneTitleTwo" : "together.noneTitle")}
          body={t(how ? "together.noneWay" : "together.none")}
        />
      ) : null}
      {section(t(two ? "together.allTwo" : "together.all"), all, 6)}
      {section(t(two ? "together.almostTwo" : "together.almost"), almost)}
      {ideas.length > 0 ? (
        <GameRow title={t(two ? "together.ideasTwo" : "together.ideas")}>
          {ideas.map((game) => (
            <li key={game.id} className="w-32 shrink-0 snap-start sm:w-36">
              <SuggestedGame gameId={game.id} title={game.title} list={list}>
                <GameCard game={game} />
              </SuggestedGame>
            </li>
          ))}
        </GameRow>
      ) : null}
    </>
  );
}

/** For visitors who were sent the link: who's asking, and the games they have in mind. */
async function Invitation({ people }: { people: PersonBrief[] }) {
  const { all } = await listGamesTogether(
    getDb(),
    people.map(({ id }) => id),
    { limit: 12 },
  );
  const next = encodeURIComponent(togetherPath(handlesOf(people)));
  return (
    <>
      <header className="notch border border-line bg-surface px-4 py-8 text-center sm:px-10">
        <p className="font-mono text-xs tracking-widest text-signal-text uppercase">
          {t("together.link")}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          {people.map((person) => (
            <Avatar key={person.id} user={person} size={72} />
          ))}
        </div>
        <h1 className="mt-5 text-2xl font-bold text-balance break-words sm:text-3xl">
          {t("together.visitorTitle", { names: namesOf(people) })}
        </h1>
        <p className="mx-auto mt-3 max-w-md text-ink-muted">{t("together.visitorBody")}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href={`/sign-up?next=${next}`} className={buttonClass("primary")}>
            {t("home.pitchCta")}
          </Link>
          <Link href={`/sign-in?next=${next}`} className={buttonClass("secondary")}>
            {t("home.pitchSignIn")}
          </Link>
        </div>
      </header>
      {all.length > 0 ? (
        <section>
          <SectionTitle>{t("together.visitorGames")}</SectionTitle>
          <ul className={cards}>
            {all.map(({ game, ways }, i) => (
              <li key={game.id}>
                <GameCard game={game} size="fill" eager={i < 6} />
                <p className="mt-2 text-xs text-ink-muted">
                  {ways.map((way) => t(`together.way.${way}`)).join(" · ")}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

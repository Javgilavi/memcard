import {
  getCommentCounts,
  getListLikes,
  isBlockedEitherWay,
  isCommunityModerator,
  listComments,
  listMoreLists,
  listPlayedAmong,
  summarizePlayed,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Comments } from "@/components/comments/comments";
import { GameCard, GameGrid } from "@/components/game/game-card";
import { PlayedBar, PlayedMark } from "@/components/game/played";
import { gameCount, ListCard } from "@/components/list/list-card";
import { ProfileBar } from "@/components/profile/profile-bar";
import { StartYours } from "@/components/profile/start-yours";
import { LikeButton } from "@/components/save/like-button";
import { JsonLd } from "@/components/seo/json-ld";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass, Mono, SectionTitle } from "@/components/ui/primitives";
import { ReportForm } from "@/components/ui/report-form";
import { ShareButton } from "@/components/ui/share-button";
import { PageTransition } from "@/components/ui/transitions";
import { formatDate, formatYear } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { getViewer } from "@/lib/session";
import { absoluteUrl, openGraphBase } from "@/lib/site";
import { truncate } from "@/lib/text";
import { reportShelfAction, setShelfLikedAction } from "../actions";
import { canBeTicked, loadList, shelfPath } from "../load";

type Props = { params: Promise<{ handle: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle, id } = await params;
  const loaded = await loadList(handle, id);
  if (!loaded) return MISSING;
  const { profile, list } = loaded;
  const path = shelfPath(profile.handle, list.id);
  const description = list.description
    ? truncate(list.description, 200)
    : tn("lists.metaDescription", list.items.length, {
        title: list.title,
        name: profile.name,
      });
  return {
    title: `${list.title} · ${profile.name}`,
    description,
    alternates: { canonical: path },
    // An empty list is a thin page: not worth a search result yet.
    ...(list.items.length === 0 || list.isPrivate || list.isHidden
      ? { robots: { index: false } }
      : {}),
    openGraph: { ...openGraphBase, title: list.title, description, url: path },
  };
}

export default async function ListPage({ params }: Props) {
  const { handle, id } = await params;
  const [loaded, viewer] = await Promise.all([loadList(handle, id), getViewer()]);
  if (!loaded) notFound();
  const { profile, list } = loaded;
  const isMe = viewer?.id === profile.id;
  const base = `/u/${encodeURIComponent(profile.handle)}/shelves`;
  const path = shelfPath(profile.handle, list.id);
  const db = getDb();
  // Only its owner sees it: nothing to like, talk about or share.
  const closed = list.isPrivate || list.isHidden;
  const [played, more, [likes, comments, commentCounts, moderator, blocked]] = await Promise.all([
    viewer
      ? listPlayedAmong(
          db,
          viewer.id,
          list.items.map((game) => game.id),
        )
      : undefined,
    listMoreLists(db, list),
    closed
      ? ([null, null, null, false, false] as const)
      : Promise.all([
          getListLikes(db, list.id, viewer?.id),
          listComments(db, { listId: list.id }, { viewerId: viewer?.id }),
          getCommentCounts(db, { listIds: [list.id] }),
          viewer ? isCommunityModerator(db, viewer.id) : false,
          viewer && !isMe ? isBlockedEitherWay(db, viewer.id, profile.id) : false,
        ]),
  ]);
  // Nobody needs telling that they've played everything on a shelf of their own.
  const complete = played?.size === list.items.length;
  const count =
    played && list.items.length > 1 && !(isMe && complete) ? summarizePlayed(played) : null;
  const Items = list.ranked ? "ol" : "ul";
  // With no order to number and no notes to read, the covers say it all.
  const coversOnly = !list.ranked && list.items.every((game) => !game.note);
  const structured = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: list.title,
    url: absoluteUrl(path),
    ...(list.description ? { description: truncate(list.description, 500) } : {}),
    itemListOrder: list.ranked
      ? "https://schema.org/ItemListOrderAscending"
      : "https://schema.org/ItemListUnordered",
    numberOfItems: list.items.length,
    itemListElement: list.items.map((game, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: absoluteUrl(`/games/${game.slug}`),
      name: game.title,
    })),
  };

  return (
    <PageTransition>
      <JsonLd data={structured} />
      <article className="space-y-6">
        <ProfileBar profile={profile} />
        <header className="space-y-2">
          <h1 className="text-3xl font-bold break-words sm:text-4xl">{list.title}</h1>
          <Mono className="block">
            {[
              gameCount(list.items.length),
              list.ranked ? t("lists.rankedBadge") : null,
              t("lists.updated", { date: formatDate(list.updatedAt, "short") }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </Mono>
          {list.description ? (
            <p className="max-w-prose whitespace-pre-line">{list.description}</p>
          ) : null}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
            {likes && !blocked ? (
              <LikeButton
                label={t("likes.likeShelf")}
                signInLabel={t("likes.signInToLikeShelf")}
                count={likes.count}
                liked={likes.liked}
                signedIn={Boolean(viewer)}
                toggle={viewer && !isMe ? setShelfLikedAction.bind(null, list.id) : undefined}
              />
            ) : null}
            {closed ? null : (
              <ShareButton
                path={path}
                text={t("lists.shareText", { title: list.title, name: profile.name })}
                label={t("lists.share")}
              />
            )}
            {canBeTicked(list) ? (
              <Link href={`${path}/played`} className={buttonClass("secondary", "px-3 py-1.5")}>
                {isMe ? t("checklists.dareFriends") : t("checklists.indexTitle")}
              </Link>
            ) : null}
            {isMe ? (
              <Link href={`${path}/edit`} className={buttonClass("secondary", "px-3 py-1.5")}>
                {t("lists.edit")}
              </Link>
            ) : null}
          </div>
          {list.isHidden ? (
            <p role="note" className="border-l-4 border-signal pl-3 text-sm">
              {t("safety.shelfHidden")}
            </p>
          ) : list.isPrivate ? (
            <p role="note" className="border-l-4 border-line pl-3 text-sm">
              {t("lists.privateNote")}
            </p>
          ) : null}
          {viewer && !isMe ? (
            <details className="text-sm">
              <summary className="inline-flex min-h-6 cursor-pointer items-center text-ink-muted hover:text-ink">
                {t("safety.reportShelf")}
              </summary>
              <div className="mt-2">
                <ReportForm
                  action={reportShelfAction.bind(null, list.id, profile.handle)}
                  id="report-shelf"
                />
              </div>
            </details>
          ) : null}
        </header>

        {count ? <PlayedBar count={count} total={list.items.length} /> : null}

        {list.items.length === 0 ? (
          <EmptyState
            title={t("lists.noGames")}
            action={
              isMe ? (
                <Link href={`${path}/edit`} className={buttonClass("primary")}>
                  {t("lists.add")}
                </Link>
              ) : undefined
            }
          />
        ) : coversOnly ? (
          <GameGrid games={list.items} played={played} />
        ) : (
          <Items className="divide-y divide-line border-y border-line">
            {list.items.map((game, i) => (
              <li key={game.id} className="flex items-start gap-4 py-3">
                {list.ranked ? (
                  <span
                    aria-hidden="true"
                    className="w-8 shrink-0 pt-1 text-right font-display text-2xl font-bold text-ink-muted"
                  >
                    {i + 1}
                  </span>
                ) : null}
                <GameCard game={game} size="sm" showStore={false} eager={i < 8} />
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/games/${game.slug}`}
                    className="font-game text-lg leading-tight hover:text-signal-text"
                  >
                    {game.title}
                  </Link>
                  {game.firstReleasedOn ? (
                    <Mono className="ml-2">{formatYear(game.firstReleasedOn)}</Mono>
                  ) : null}
                  {played?.has(game.id) ? (
                    <span className="ml-2 align-middle">
                      <PlayedMark rating={played.get(game.id) ?? null} />
                    </span>
                  ) : null}
                  {game.note ? (
                    <p className="mt-1 text-sm whitespace-pre-line text-ink-muted">{game.note}</p>
                  ) : null}
                </div>
              </li>
            ))}
          </Items>
        )}

        {comments ? (
          <Comments
            place={{ listId: list.id, handle: profile.handle }}
            comments={comments}
            total={commentCounts?.get(list.id) ?? comments.length}
            viewer={viewer}
            ownerId={profile.id}
            moderator={moderator}
            blocked={blocked}
          />
        ) : null}

        {more.length > 0 ? (
          <section>
            <SectionTitle>{t("lists.more", { name: profile.name })}</SectionTitle>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {more.map((other) => (
                <li key={other.id}>
                  <ListCard list={other} href={`${base}/${other.id}`} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {viewer ? null : <StartYours text={t("lists.startYours")} />}
      </article>
    </PageTransition>
  );
}

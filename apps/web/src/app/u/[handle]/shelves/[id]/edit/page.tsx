import { MAX_LIST_ITEMS, searchGames } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MiniCard } from "@/components/game/game-card";
import { ListForm } from "@/components/list/list-form";
import { NoteForm } from "@/components/list/note-form";
import { ActionForm } from "@/components/ui/action-form";
import { ConfirmButton } from "@/components/ui/confirm-button";
import Link from "@/components/ui/link";
import { buttonClass, Input, Mono, SectionTitle } from "@/components/ui/primitives";
import { t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { requireViewer } from "@/lib/session";
import {
  addToListAction,
  deleteListAction,
  moveListItemAction,
  removeFromListAction,
  setNoteAction,
  updateListAction,
} from "../../actions";
import { loadList } from "../../load";

type Props = {
  params: Promise<{ handle: string; id: string }>;
  searchParams: Promise<{ q?: string }>;
};

export const metadata: Metadata = { robots: { index: false } };

const iconButton =
  "inline-flex size-9 items-center justify-center rounded-sm border border-line bg-surface text-ink hover:border-ink-muted disabled:opacity-60";

/** The owner's editor: details, order, notes, and a catalogue search to add games. */
export default async function EditListPage({ params, searchParams }: Props) {
  const { handle, id } = await params;
  const viewer = await requireViewer(`/u/${handle}/shelves/${id}/edit`);
  const loaded = await loadList(handle, id);
  if (!loaded || loaded.profile.id !== viewer.id) notFound();
  const { list } = loaded;
  const path = `/u/${encodeURIComponent(loaded.profile.handle)}/shelves/${list.id}`;
  const query = (firstValues(await searchParams).q ?? "").trim().slice(0, 100);
  const results = query ? await searchGames(getDb(), query, 8) : [];
  const onList = new Set(list.items.map((item) => item.id));
  const full = list.items.length >= MAX_LIST_ITEMS;
  const last = list.items.length;

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 text-2xl font-bold break-words sm:text-3xl">
          {t("lists.editTitle", { title: list.title })}
        </h1>
        <Link href={path} className={buttonClass("primary")}>
          {t("lists.done")}
        </Link>
      </div>

      <section aria-labelledby="list-details" className="max-w-lg">
        <h2 id="list-details" className="mb-3 font-display text-lg font-bold">
          {t("lists.details")}
        </h2>
        <ListForm
          action={updateListAction.bind(null, list.id)}
          initial={{
            title: list.title,
            description: list.description,
            ranked: list.ranked,
            isPrivate: list.isPrivate,
          }}
          submitLabel={t("lists.saveDetails")}
        />
      </section>

      <section>
        <SectionTitle>
          {t("lists.gamesHeading", { count: list.items.length, max: MAX_LIST_ITEMS })}
        </SectionTitle>
        {list.items.length === 0 ? (
          <p className="text-ink-muted">{t("lists.noGamesMine")}</p>
        ) : (
          <ol className="divide-y divide-line">
            {list.items.map((game, index) => (
              <li key={game.id} className="space-y-2 py-3">
                {/* On phones the controls wrap under the title, so it keeps its width. */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className="w-7 shrink-0 text-right font-mono text-sm text-ink-muted">
                    {index + 1}
                  </span>
                  <MiniCard game={game} />
                  <span className="min-w-0 flex-1 basis-40 font-semibold break-words">
                    {game.title}
                  </span>
                  <div className="ml-auto flex items-center gap-2">
                    <ActionForm action={moveListItemAction.bind(null, list.id, game.id, index)}>
                      <button
                        type="submit"
                        className={iconButton}
                        disabled={index === 0}
                        aria-label={t("lists.moveUp", { title: game.title })}
                      >
                        <span aria-hidden="true">↑</span>
                      </button>
                    </ActionForm>
                    <ActionForm action={moveListItemAction.bind(null, list.id, game.id, index + 2)}>
                      <button
                        type="submit"
                        className={iconButton}
                        disabled={index === last - 1}
                        aria-label={t("lists.moveDown", { title: game.title })}
                      >
                        <span aria-hidden="true">↓</span>
                      </button>
                    </ActionForm>
                    <ActionForm action={removeFromListAction.bind(null, list.id, game.id)}>
                      <button
                        type="submit"
                        className={buttonClass("danger", "px-3 py-1.5")}
                        aria-label={t("lists.removeGame", { title: game.title })}
                      >
                        {t("lists.remove")}
                      </button>
                    </ActionForm>
                  </div>
                </div>
                <details className="ml-10">
                  <summary className="cursor-pointer text-sm text-ink-muted">
                    {t("lists.note")}
                    {game.note ? `: ${game.note}` : ""}
                  </summary>
                  <div className="mt-2 max-w-lg">
                    <NoteForm
                      action={setNoteAction.bind(null, list.id, game.id)}
                      note={game.note}
                      gameTitle={game.title}
                      id={`note-${game.id}`}
                    />
                  </div>
                </details>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="list-add">
        <SectionTitle>
          <span id="list-add">{t("lists.add")}</span>
        </SectionTitle>
        {full ? (
          <p className="text-ink-muted">{t("lists.full", { max: MAX_LIST_ITEMS })}</p>
        ) : (
          <>
            <search>
              <form className="flex max-w-lg items-end gap-2">
                <div className="flex-1">
                  <label htmlFor="list-search" className="block text-sm font-semibold">
                    {t("lists.search")}
                  </label>
                  <Input id="list-search" name="q" type="search" defaultValue={query} />
                </div>
                <button type="submit" className={buttonClass("secondary")}>
                  {t("lists.searchButton")}
                </button>
              </form>
            </search>
            {query && results.length === 0 ? (
              <p className="mt-3 text-ink-muted" role="status">
                {t("lists.noResults", { query })}
              </p>
            ) : null}
            {results.length > 0 ? (
              <ul className="mt-3 divide-y divide-line" aria-label={t("lists.search")}>
                {results.map((game) => (
                  <li key={game.id} className="flex items-center gap-3 py-2">
                    <MiniCard game={game} />
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{game.title}</span>
                      {game.firstReleasedOn ? (
                        <Mono className="ml-2">{game.firstReleasedOn.slice(0, 4)}</Mono>
                      ) : null}
                    </span>
                    {onList.has(game.id) ? (
                      <Mono>{t("lists.onList")}</Mono>
                    ) : (
                      <ActionForm action={addToListAction.bind(null, list.id, game.id)}>
                        <button
                          type="submit"
                          className={buttonClass("secondary", "px-3 py-1.5")}
                          aria-label={t("lists.addGameTo", { title: game.title })}
                        >
                          {t("lists.addGame")}
                        </button>
                      </ActionForm>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </section>

      <ActionForm
        action={deleteListAction.bind(null, list.id)}
        className="border-t border-line pt-6"
      >
        <ConfirmButton message={t("lists.deleteConfirm")} className={buttonClass("danger")}>
          {t("lists.delete")}
        </ConfirmButton>
      </ActionForm>
    </div>
  );
}

import { MAX_LIST_ITEMS } from "@memcard/core";
import { toggleGameInListAction } from "@/app/u/[handle]/shelves/actions";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";

/** On a game's page: the viewer's lists as toggles, and a new list starting with the game. */
export function AddToList({
  lists,
  game,
  newListHref,
}: {
  lists: { id: string; title: string; has: boolean; count: number }[];
  game: { id: string; slug: string; title: string };
  newListHref: string;
}) {
  const onSome = lists.some((list) => list.has);
  return (
    <details className="group text-sm">
      <summary className="inline-flex min-h-6 cursor-pointer items-center gap-1 font-semibold hover:text-signal-text">
        {t("lists.addToList")}
        {onSome ? <span aria-hidden="true"> ✓</span> : null}
      </summary>
      <div className="mt-2 space-y-2">
        {lists.length === 0 ? <p className="text-ink-muted">{t("lists.noListsYet")}</p> : null}
        <ul className="flex flex-wrap gap-2">
          {lists.map((list) => (
            <li key={list.id} className="max-w-full">
              <form
                action={toggleGameInListAction.bind(null, list.id, game.id, game.slug, !list.has)}
              >
                <button
                  type="submit"
                  aria-pressed={list.has}
                  // A full list can still let the game go, but takes no more.
                  disabled={!list.has && list.count >= MAX_LIST_ITEMS}
                  className={`inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-2xl text-left border px-3 py-1 transition disabled:opacity-60 ${
                    list.has
                      ? "border-signal bg-signal text-on-signal"
                      : "border-line bg-surface hover:border-ink-muted"
                  }`}
                >
                  <span aria-hidden="true">{list.has ? "✓" : "+"}</span>
                  <span className="min-w-0">{list.title}</span>
                  {!list.has && list.count >= MAX_LIST_ITEMS ? (
                    <span className="font-mono text-xs">{t("lists.fullChip")}</span>
                  ) : null}
                </button>
              </form>
            </li>
          ))}
        </ul>
        <Link
          href={newListHref}
          className="inline-block font-semibold text-signal-text hover:underline"
        >
          {t("lists.newWith", { title: game.title })}
        </Link>
      </div>
    </details>
  );
}

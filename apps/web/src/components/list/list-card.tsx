import type { ListPreview } from "@memcard/core";
import Link from "@/components/ui/link";
import { formatDate } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import { MiniCard } from "../game/game-card";
import { Avatar } from "../profile/avatar";
import { Mono } from "../ui/primitives";

export const gameCount = (count: number) =>
  count === 1 ? t("lists.countOne") : t("lists.count", { count });

/** A shelf as a card: its first four covers, name and size, and who made it when shown away from their profile. */
export function ListCard({
  list,
  href,
  owner,
}: {
  /** `isPrivate` and `isHidden`: only in its owner's own listing. */
  list: Omit<ListPreview, "isPrivate" | "isHidden"> & { isPrivate?: boolean; isHidden?: boolean };
  href: string;
  owner?: { name: string; image: string | null };
}) {
  // Always four places, like a memory card's slots; unused ones stay empty.
  const slots = [0, 1, 2, 3].map((i) => list.games[i]);
  return (
    <Link
      href={href}
      className="notch group flex h-full flex-col gap-3 border border-line bg-surface p-3 transition hover:border-ink-muted"
    >
      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
        {slots.map((game, i) =>
          game ? (
            <MiniCard
              key={game.id}
              game={game}
              className="w-full"
              // A quarter of the card: about 80px on a phone, less in wider grids.
              sizes="(min-width: 640px) 64px, 25vw"
            />
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: empty slots have nothing else to key on
            <div key={`empty-${i}`} className="notch-sm aspect-[3/4] bg-ink/5" />
          ),
        )}
      </div>
      <div className="min-w-0">
        <h3 className="font-semibold leading-tight break-words group-hover:text-signal-text">
          {list.title}
        </h3>
        {owner ? (
          <p className="mt-1 flex min-w-0 items-center gap-1.5 text-sm text-ink-muted">
            <span aria-hidden="true" className="shrink-0">
              <Avatar user={owner} size={20} />
            </span>
            <span className="truncate">{t("lists.by", { name: owner.name })}</span>
          </p>
        ) : null}
        <Mono>
          {[
            gameCount(list.count),
            list.ranked ? t("lists.rankedBadge") : null,
            list.likes ? tn("likes.count", list.likes) : null,
            list.comments ? tn("comments.count", list.comments) : null,
            list.isPrivate ? t("lists.privateBadge") : null,
            list.isHidden ? t("safety.hiddenBadge") : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </Mono>
        {list.description ? (
          <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{list.description}</p>
        ) : null}
        <p className="mt-1 font-mono text-[10px] text-ink-muted">
          {t("lists.updated", { date: formatDate(list.updatedAt, "short") })}
        </p>
      </div>
    </Link>
  );
}

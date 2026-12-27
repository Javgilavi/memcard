import { type DiaryEntry, isPlayMonth } from "@memcard/core";
import Link from "@/components/ui/link";
import { formatDayShort, formatMonth } from "@/lib/format";
import { t } from "@/lib/i18n";
import { playedMonthPath } from "@/lib/months";
import { GameCard } from "../game/game-card";
import { RatingBlocks } from "../game/rating-blocks";
import { Mono } from "../ui/primitives";

/**
 * Diary timeline: grouped by month, day number in mono down the left. What was played nobody knows
 * when (imported without dates) comes last, under a heading of its own.
 */
export function DiaryList({
  entries,
  emptyLabel,
  handle,
}: {
  entries: DiaryEntry[];
  emptyLabel: string;
  /** Whose diary it is: each month leads to their page about it. */
  handle: string;
}) {
  if (entries.length === 0) return <p className="text-ink-muted">{emptyLabel}</p>;

  const months = new Map<string, DiaryEntry[]>();
  for (const entry of entries) {
    const key = entry.day?.slice(0, 7) ?? "";
    months.set(key, [...(months.get(key) ?? []), entry]);
  }

  return (
    <div className="space-y-8">
      {[...months.entries()].map(([month, items]) => (
        <section key={month}>
          <h3 className="mb-2 font-mono text-xs tracking-widest text-ink-muted uppercase">
            {isPlayMonth(month) ? (
              <Link
                href={playedMonthPath(handle, month)}
                className="inline-flex min-h-6 items-center gap-1 hover:text-signal-text hover:underline"
              >
                {formatMonth(month)} <span aria-hidden="true">→</span>
              </Link>
            ) : month ? (
              formatMonth(month)
            ) : (
              t("diary.noDate")
            )}
          </h3>
          <ul className="divide-y divide-line border-y border-line">
            {items.map((entry) => (
              <li key={entry.id} className="flex items-center gap-4 py-2">
                {entry.day ? (
                  <span className="w-7 text-right font-mono text-lg text-ink-muted">
                    {formatDayShort(entry.day)}
                  </span>
                ) : null}
                <GameCard game={entry.game} size="sm" link={false} />
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/saves/${entry.id}`}
                    className="font-game text-[15px] hover:text-signal-text"
                  >
                    {entry.game.title}
                  </Link>
                  <div className="flex flex-wrap items-center gap-x-3">
                    <RatingBlocks rating={entry.rating} size="sm" />
                    {entry.platform ? <Mono>{entry.platform}</Mono> : null}
                    {entry.isReplay ? <Mono>{t("save.replayBadge")}</Mono> : null}
                    {entry.review ? <Mono>✎</Mono> : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

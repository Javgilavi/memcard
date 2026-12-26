import type { GoalProgress, listFinishedInYear } from "@memcard/core";
import { coverTransitionName, MiniCard, PHONE_THUMB } from "@/components/game/game-card";
import { MorphLink } from "@/components/game/morph-link";
import Link from "@/components/ui/link";
import { ProgressBar } from "@/components/ui/progress-bar";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";

/** Up to this many, each game of a goal has its own slot. Past it, a bar says how full it is. */
const MOST_SLOTS = 60;

/**
 * A goal as a memory card: a slot per game, filled with the covers of the ones finished, in order.
 * A full one turns to foil, like a Game of the Year.
 */
export function GoalSlots({
  goal,
  games,
  playNext = false,
}: {
  goal: GoalProgress;
  games: Awaited<ReturnType<typeof listFinishedInYear>>;
  /** Its owner's, while there's time: the first free slot leads to "What to play next". */
  playNext?: boolean;
}) {
  const { year, target, finished } = goal;
  const full = finished >= target;
  const slotted = Math.max(target, finished) <= MOST_SLOTS;
  const free = slotted
    ? Array.from({ length: Math.max(0, target - finished) }, (_, i) => finished + i + 1)
    : [];

  return (
    <section
      aria-labelledby="goal-card"
      className={`notch relative p-2 sm:p-2.5 ${full ? "holo text-[#1b1a17]" : "bg-signal text-on-signal"}`}
    >
      <div className="notch-art relative bg-surface p-3 text-ink sm:p-4">
        {slotted ? null : <ProgressBar done={finished} total={target} className="mb-4 h-4" />}
        {games.length + free.length > 0 ? (
          <ol className="appear grid grid-cols-5 gap-2 sm:grid-cols-8 sm:gap-2.5 lg:grid-cols-12">
            {games.map((game) => (
              <li key={game.id}>
                <MorphLink
                  href={`/games/${game.slug}`}
                  name={coverTransitionName(game.slug)}
                  title={t("goals.slot", {
                    title: game.title,
                    date: formatDate(game.finishedOn, "short"),
                  })}
                >
                  <MiniCard
                    game={game}
                    className="w-full"
                    sizes={`(min-width: 1024px) 80px, (min-width: 640px) 11vw, ${PHONE_THUMB}`}
                  />
                  <span className="sr-only">{game.title}</span>
                </MorphLink>
              </li>
            ))}
            {free.map((slot, i) =>
              playNext && i === 0 ? (
                <li key={slot}>
                  <Link
                    href="/next"
                    title={t("goals.playNext")}
                    className="notch-sm grid aspect-[3/4] place-items-center border-2 border-dashed border-signal bg-paper font-mono text-lg text-signal-text transition hover:bg-signal hover:text-on-signal"
                  >
                    <span aria-hidden="true">+</span>
                    <span className="sr-only">{t("goals.playNext")}</span>
                  </Link>
                </li>
              ) : (
                <li
                  key={slot}
                  aria-hidden="true"
                  className="notch-sm grid aspect-[3/4] place-items-center border-2 border-dashed border-line font-mono text-[11px] text-ink-muted"
                >
                  {slot}
                </li>
              ),
            )}
          </ol>
        ) : (
          <p className="text-sm text-ink-muted">{t("goals.noneYet")}</p>
        )}
      </div>
      <div className="relative flex items-baseline justify-between gap-4 px-1 pt-2 pb-0.5 sm:pt-2.5">
        <h2 id="goal-card" className="truncate font-game text-lg leading-tight sm:text-xl">
          {t("goals.cardTitle", { year })}
        </h2>
        <p className="shrink-0 font-mono text-xs tracking-tight sm:text-sm">
          {t("goals.cardCount", { finished, target })}
        </p>
      </div>
    </section>
  );
}

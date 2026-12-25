import type { GoalProgress } from "@memcard/core";
import Link from "@/components/ui/link";
import { goalPath } from "@/lib/goals";
import { t } from "@/lib/i18n";

/** How much of a goal is done. For the eye only: the number is always written next to it. */
export function GoalBar({
  goal,
  className = "",
}: {
  goal: Pick<GoalProgress, "target" | "finished">;
  className?: string;
}) {
  const share = Math.min(1, goal.finished / goal.target);
  return (
    <span
      aria-hidden="true"
      className={`block h-2.5 overflow-hidden rounded-full bg-ink/10 ${className}`}
    >
      <span
        className={`badge-progress relative block h-full rounded-full ${share === 1 ? "holo" : "bg-signal"}`}
        style={{ width: `${share * 100}%` }}
      />
    </span>
  );
}

/** A goal in one line that opens its page: the year, how full it is and the number. */
export function GoalStrip({ goal, handle }: { goal: GoalProgress; handle: string }) {
  return (
    <Link
      href={goalPath(handle, goal.year)}
      className="group flex items-center gap-3 border border-line bg-surface px-4 py-3 transition hover:border-signal sm:gap-4"
    >
      <span className="shrink-0 text-sm font-semibold">
        {t("goals.strip", { year: goal.year })}
      </span>
      <GoalBar goal={goal} className="min-w-0 flex-1" />
      <span className="shrink-0 font-mono text-sm">
        {t("goals.progress", { finished: goal.finished, target: goal.target })}
      </span>
      <span aria-hidden="true" className="shrink-0 text-ink-muted group-hover:text-signal-text">
        →
      </span>
    </Link>
  );
}

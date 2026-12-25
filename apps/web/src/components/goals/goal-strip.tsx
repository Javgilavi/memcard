import type { GoalProgress } from "@memcard/core";
import Link from "@/components/ui/link";
import { ProgressBar } from "@/components/ui/progress-bar";
import { goalPath } from "@/lib/goals";
import { t } from "@/lib/i18n";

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
      <ProgressBar done={goal.finished} total={goal.target} className="min-w-0 flex-1" />
      <span className="shrink-0 font-mono text-sm">
        {t("goals.progress", { finished: goal.finished, target: goal.target })}
      </span>
      <span aria-hidden="true" className="shrink-0 text-ink-muted group-hover:text-signal-text">
        →
      </span>
    </Link>
  );
}

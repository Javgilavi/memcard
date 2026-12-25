import type { FollowedGoal } from "@memcard/core";
import { Avatar } from "@/components/profile/avatar";
import Link from "@/components/ui/link";
import { SectionTitle } from "@/components/ui/primitives";
import { ProgressBar } from "@/components/ui/progress-bar";
import { goalPath } from "@/lib/goals";
import { t } from "@/lib/i18n";

/** How the people a player follows are doing with theirs. */
export function FollowedGoals({ goals }: { goals: FollowedGoal[] }) {
  return (
    <section>
      <SectionTitle>{t("goals.followedTitle")}</SectionTitle>
      <ul className="grid gap-3 md:grid-cols-2">
        {goals.map(({ user, ...goal }) => (
          <li key={user.id}>
            <Link
              href={goalPath(user.handle, goal.year)}
              className="group flex items-center gap-3 border border-line bg-surface p-3 transition hover:border-signal"
            >
              <span aria-hidden="true" className="shrink-0">
                <Avatar user={user} size={36} />
              </span>
              <span className="min-w-0 flex-1 space-y-1.5">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-sm font-semibold group-hover:text-signal-text">
                    {user.name}
                  </span>
                  <span className="shrink-0 font-mono text-xs">
                    {t("goals.progress", { finished: goal.finished, target: goal.target })}
                  </span>
                </span>
                <ProgressBar done={goal.finished} total={goal.target} className="h-1.5!" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

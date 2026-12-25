import type { FollowedYear } from "@memcard/core";
import Link from "@/components/ui/link";
import { SectionTitle } from "@/components/ui/primitives";
import { t, tn } from "@/lib/i18n";
import { wrappedPath } from "@/lib/wrapped";
import { Avatar } from "./avatar";

/** The same year for the people a player follows. */
export function FollowedYears({ year, years }: { year: number; years: FollowedYear[] }) {
  return (
    <section>
      <SectionTitle>{t("wrapped.followedTitle", { year })}</SectionTitle>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {years.map(({ user, games }) => (
          <li key={user.id}>
            <Link
              href={wrappedPath(user.handle, year)}
              className="group flex items-center gap-3 border border-line bg-surface p-3 transition hover:border-signal"
            >
              <span aria-hidden="true" className="shrink-0">
                <Avatar user={user} size={36} />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold group-hover:text-signal-text">
                {user.name}
              </span>
              <span className="shrink-0 font-mono text-xs">{tn("ratings.games", games)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

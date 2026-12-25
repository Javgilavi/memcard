"use client";

import { useState, useSyncExternalStore } from "react";
import { hideGoalInviteAction } from "@/app/goals/actions";
import Link from "@/components/ui/link";
import { GOAL_HIDDEN_COOKIE, GOAL_HIDDEN_SECONDS } from "@/lib/goal-invite";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";

const never = () => () => {};

/**
 * Invites a player to set a goal for `year`. On Home it can be closed for good: like the daily
 * banner (components/daily/daily-banner.tsx), the browser remembers it by itself, and the form is
 * there for a click before the page's script has loaded.
 */
export function GoalInvite({
  year,
  href,
  closable = false,
}: {
  year: number;
  href: string;
  closable?: boolean;
}) {
  const [closed, setClosed] = useState(false);
  // Going back to Home shows the page as it was, from before this was closed.
  const closedEarlier = useSyncExternalStore(
    never,
    () => document.cookie.split("; ").includes(`${GOAL_HIDDEN_COOKIE}=${year}`),
    () => false,
  );
  if (closable && (closed || closedEarlier)) return null;

  return (
    <section
      aria-label={t("goals.strip", { year })}
      className={`notch relative flex items-center gap-3 border border-dashed border-line bg-surface py-3 pl-3 sm:gap-4 sm:pl-4 ${closable ? "pr-11" : "pr-4"}`}
    >
      <EmptySlots />
      <p className="min-w-0 flex-1 text-sm leading-snug">
        <span className="block font-bold">{t("goals.invite", { year })}</span>
        <span className="block text-ink-muted">{t("goals.inviteBody")}</span>
      </p>
      <Link href={href} className={buttonClass("primary", "shrink-0 px-3 py-1.5")}>
        {t("goals.inviteAction")}
      </Link>
      {closable ? (
        <form
          action={hideGoalInviteAction.bind(null, year)}
          onSubmit={(event) => {
            event.preventDefault();
            // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is missing in Safari before 18.4
            document.cookie = `${GOAL_HIDDEN_COOKIE}=${year}; Path=/; Max-Age=${GOAL_HIDDEN_SECONDS}; SameSite=Lax`;
            setClosed(true);
          }}
          className="absolute top-1/2 right-1.5 -translate-y-1/2"
        >
          <button
            type="submit"
            aria-label={t("goals.inviteClose")}
            className="grid size-9 place-items-center text-ink-muted hover:text-ink"
          >
            <svg
              viewBox="0 0 16 16"
              className="size-4"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
            </svg>
          </button>
        </form>
      ) : null}
    </section>
  );
}

/** A tiny memory card with its first slots taken. Decorative. */
function EmptySlots() {
  return (
    <span aria-hidden="true" className="hidden shrink-0 grid-cols-3 gap-1 min-[380px]:grid">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className={`h-4 w-3 rounded-[2px] ${i < 2 ? "bg-signal" : "border border-dashed border-ink-muted"}`}
        />
      ))}
    </span>
  );
}

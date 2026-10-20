"use client";

import { useOptimistic, useTransition } from "react";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";
import { useToast } from "../ui/toast";

/** Follow / unfollow with an instant response; reverts if the server says no. */
export function FollowButton({
  following,
  name,
  toggle,
}: {
  following: boolean;
  name: string;
  toggle: (follow: boolean) => Promise<{ ok: boolean; message?: string }>;
}) {
  const toast = useToast();
  const [optimistic, setOptimistic] = useOptimistic(following);
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      aria-pressed={optimistic}
      onClick={() =>
        startTransition(async () => {
          const next = !optimistic;
          setOptimistic(next);
          const result = await toggle(next);
          if (!result.ok) toast(result.message ?? t("errors.generic"), "error");
          else if (next) toast(t("profile.nowFollowing", { name }));
        })
      }
      className={buttonClass(optimistic ? "secondary" : "primary", "px-4 py-1.5")}
    >
      {optimistic ? t("profile.following") : t("profile.follow")}
    </button>
  );
}

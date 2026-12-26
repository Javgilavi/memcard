"use client";

import { useOptimistic } from "react";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";
import { useToast } from "../ui/toast";
import { useSend } from "../ui/use-send";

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
  const [pending, send] = useSend();

  return (
    <button
      type="button"
      disabled={pending}
      aria-pressed={optimistic}
      onClick={() =>
        send(async () => {
          const next = !optimistic;
          setOptimistic(next);
          const result = await toggle(next);
          if (result.ok && next) toast(t("profile.nowFollowing", { name }));
          return result;
        })
      }
      className={buttonClass(optimistic ? "secondary" : "primary", "px-4 py-1.5")}
    >
      {optimistic ? t("profile.following") : t("profile.follow")}
    </button>
  );
}

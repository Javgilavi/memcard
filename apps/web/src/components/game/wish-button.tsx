"use client";

import type { LibraryStatus } from "@memcard/core"; // type-only: erased, so no server code reaches the client
import { useOptimistic, useTransition } from "react";
import { t } from "@/lib/i18n";
import { SignInLink } from "../ui/sign-in-link";
import { useToast } from "../ui/toast";
import { wishAction } from "./wish-action";

const SHAPE =
  "mt-2 flex min-h-9 w-full items-center justify-center gap-1 border text-sm font-semibold transition";
const PLAIN = "border-line bg-surface hover:border-signal hover:text-signal-text";
// As on the game's own page (StatusPicker).
const WISHED = "border-transparent bg-amber text-[#1b1a17]";

/**
 * One tap to put a game to come on the wishlist, or to take it off. With any other status it only
 * says which. `status` is undefined for visitors: the button takes them to sign in.
 */
export function WishButton({
  gameId,
  title,
  status,
}: {
  gameId: string;
  title: string;
  status: LibraryStatus | null | undefined;
}) {
  const toast = useToast();
  const [shown, show] = useOptimistic(status);
  const [, start] = useTransition();
  const wished = shown === "wishlist";
  const label = (
    <>
      <span aria-hidden="true">{wished ? "✓" : "+"}</span> {t("status.wishlist")}
      <span className="sr-only"> {title}</span>
    </>
  );
  if (shown === undefined) return <SignInLink className={`${SHAPE} ${PLAIN}`}>{label}</SignInLink>;
  if (shown && !wished)
    return (
      <p className="mt-2 flex min-h-9 items-center justify-center text-sm font-semibold text-ink-muted">
        {t(`status.${shown}`)}
      </p>
    );
  return (
    <button
      type="button"
      aria-pressed={wished}
      onClick={() =>
        start(async () => {
          show(wished ? null : "wishlist");
          const result = await wishAction(gameId, !wished);
          if (!result.ok) toast(result.message ?? t("errors.generic"), "error");
        })
      }
      className={`${SHAPE} motion-safe:active:scale-95 ${wished ? WISHED : PLAIN}`}
    >
      {label}
    </button>
  );
}

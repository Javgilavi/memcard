"use client";

import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";
import { useToast } from "../ui/toast";
import { useSend } from "../ui/use-send";

/**
 * Brings the player's Steam wishlist here and keeps it up to date, or stops doing it: in Settings
 * and, until they do, on their wishlist itself.
 */
export function SteamWishlist({ on, act }: { on: boolean; act: () => Promise<FormState> }) {
  const toast = useToast();
  const [pending, send] = useSend();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-l-2 border-line pl-3 text-sm">
      <p className="min-w-52 flex-1 text-ink-muted">
        {t(on ? "connections.wishlistOn" : "connections.wishlistOffer")}
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          send(async () => {
            const result = await act();
            if (result?.ok && result.message) toast(result.message);
            return result;
          })
        }
        className={buttonClass("secondary", "px-3 py-1.5")}
      >
        {on
          ? t("connections.wishlistStop")
          : t(pending ? "connections.wishlistBringing" : "connections.wishlistBring")}
      </button>
    </div>
  );
}

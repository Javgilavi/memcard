"use client";

import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";
import { useSend } from "../ui/use-send";

/** Fills a player's empty slots with the games shown next to it. The page shows them there after. */
export function FillSlots({ act }: { act: () => Promise<FormState> }) {
  const [pending, send] = useSend();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => send(act)}
      className={buttonClass("primary")}
    >
      {t(pending ? "save.saving" : "profile.slotsFill")}
    </button>
  );
}

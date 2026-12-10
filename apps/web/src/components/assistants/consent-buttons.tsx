"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";

/**
 * Allow or cancel on /connect. The OAuth provider's client plugin sends the signed request from
 * the address along; Better Auth answers with where to send the player next (back to the
 * assistant, with a code or a refusal).
 */
export function ConsentButtons() {
  const [pending, setPending] = useState<"allow" | "deny" | null>(null);
  const [failed, setFailed] = useState(false);

  async function answer(accept: boolean) {
    setPending(accept ? "allow" : "deny");
    setFailed(false);
    const result = await authClient.oauth2.consent({ accept });
    const next = result.data as { url?: string } | null;
    if (next?.url) {
      window.location.assign(next.url);
      return;
    }
    setPending(null);
    setFailed(true);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className={buttonClass("primary")}
          disabled={pending !== null}
          onClick={() => answer(true)}
        >
          {pending === "allow" ? t("connect.working") : t("connect.allow")}
        </button>
        <button
          type="button"
          className={buttonClass("secondary")}
          disabled={pending !== null}
          onClick={() => answer(false)}
        >
          {t("connect.deny")}
        </button>
      </div>
      {failed ? (
        <p role="alert" className="text-sm text-signal-text">
          {t("connect.failed")}
        </p>
      ) : null}
    </div>
  );
}

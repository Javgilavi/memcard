"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/ui/submit-button";
import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";

/** "Play it", with a message if the game couldn't be started (it left the catalogue, say). */
export function PlayItForm({ action }: { action: (state: FormState) => Promise<FormState> }) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-2">
      <SubmitButton pendingLabel={t("picker.starting")}>{t("picker.play")}</SubmitButton>
      {state && !state.ok ? (
        <p role="alert" className="text-sm text-signal-text">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

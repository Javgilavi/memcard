"use client";

import { SubmitButton } from "@/components/ui/submit-button";
import { useForm } from "@/components/ui/use-form";
import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";

/** "Play it", with a message if the game couldn't be started (it left the catalogue, say). */
export function PlayItForm({ action }: { action: (state: FormState) => Promise<FormState> }) {
  const { form, state } = useForm(action);
  return (
    <form {...form} className="space-y-2">
      <SubmitButton pendingLabel={t("picker.starting")}>{t("picker.play")}</SubmitButton>
      {state && !state.ok ? (
        <p role="alert" className="text-sm text-signal-text">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

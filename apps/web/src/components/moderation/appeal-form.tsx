"use client";

import { useActionState } from "react";
import type { DraftState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { FieldError, Label, Textarea } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";

/** The player's side of a decision, sent once. A failed send keeps what was typed. */
export function AppealForm({
  action,
}: {
  action: (state: DraftState, data: FormData) => Promise<DraftState>;
}) {
  const [state, formAction] = useActionState(action, null);
  const error = state && !state.ok ? (state.fields?.appeal ?? state.message) : undefined;
  return (
    <form action={formAction} className="space-y-3">
      <div>
        <Label htmlFor="appeal">{t("decision.appealLabel")}</Label>
        <Textarea
          id="appeal"
          name="appeal"
          rows={5}
          minLength={10}
          maxLength={1000}
          required
          defaultValue={state?.draft}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "appeal-error" : undefined}
        />
        <FieldError id="appeal-error" message={error} />
      </div>
      <SubmitButton>{t("decision.appealSend")}</SubmitButton>
    </form>
  );
}

"use client";

import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { FieldError, Label, Textarea } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";
import { useForm } from "../ui/use-form";

/** The player's side of a decision, sent once. */
export function AppealForm({
  action,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
}) {
  const { form, errors, problem } = useForm(action);
  const error = errors.appeal ?? problem;
  return (
    <form {...form} className="space-y-3">
      <div>
        <Label htmlFor="appeal">{t("decision.appealLabel")}</Label>
        <Textarea
          id="appeal"
          name="appeal"
          rows={5}
          minLength={10}
          maxLength={1000}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "appeal-error" : undefined}
        />
        <FieldError id="appeal-error" message={error} />
      </div>
      <SubmitButton>{t("decision.appealSend")}</SubmitButton>
    </form>
  );
}

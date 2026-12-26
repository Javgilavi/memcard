"use client";

import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { FieldError, Label, Textarea } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";
import { useForm } from "../ui/use-form";

/** The note under one game on a list. */
export function NoteForm({
  action,
  note,
  gameTitle,
  id,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  note: string;
  gameTitle: string;
  id: string;
}) {
  const { form, state, errors, problem } = useForm(action);
  return (
    <form {...form} className="space-y-2">
      <Label htmlFor={id}>{t("lists.noteFor", { title: gameTitle })}</Label>
      <Textarea
        id={id}
        name="note"
        defaultValue={note}
        maxLength={280}
        rows={2}
        aria-describedby={`${id}-hint`}
      />
      <p id={`${id}-hint`} className="text-xs text-ink-muted">
        {t("lists.noteHint")}
      </p>
      <FieldError message={errors.note ?? problem} />
      <div className="flex items-center gap-3">
        <SubmitButton variant="secondary" className="px-3 py-1.5">
          {t("lists.saveNote")}
        </SubmitButton>
        {state?.ok ? (
          <span role="status" className="text-sm font-semibold text-ink">
            {t("lists.saved")}
          </span>
        ) : null}
      </div>
    </form>
  );
}

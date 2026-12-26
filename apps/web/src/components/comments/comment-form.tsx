"use client";

import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { DraftNotice } from "../ui/draft-notice";
import { FieldError, Label, Textarea } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";
import { useForm } from "../ui/use-form";

/** Writes a comment under a review or shelf, or edits one. */
export function CommentForm({
  action,
  draftName,
  id,
  initial,
  submitLabel,
  label = t("comments.label"),
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  /** What a comment that's left half written is kept as. */
  draftName: string;
  id: string;
  initial?: { body: string; hasSpoilers: boolean };
  submitLabel: string;
  label?: string;
}) {
  const { form, errors, problem, draft } = useForm(action, draftName);
  const error = errors.body ?? problem;
  return (
    <form {...form} className="space-y-2">
      <DraftNotice draft={draft} />
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        key={`body-${draft.key}`}
        id={id}
        name="body"
        rows={3}
        maxLength={2000}
        required
        defaultValue={draft.typed("body", initial?.body)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      <FieldError id={`${id}-error`} message={error} />
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm">
          <input
            key={draft.key}
            type="checkbox"
            name="hasSpoilers"
            defaultChecked={draft.ticked("hasSpoilers", initial?.hasSpoilers)}
            className="size-4 accent-signal"
          />
          {t("comments.spoilers")}
        </label>
        <SubmitButton className="ml-auto px-3 py-1.5">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}

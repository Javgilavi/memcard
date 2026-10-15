"use client";

import { useActionState } from "react";
import type { CommentFormState } from "@/app/saves/[id]/actions";
import { t } from "@/lib/i18n";
import { FieldError, Label, Textarea } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";

/** Writes a comment under a review, or edits one. A failed send keeps what was typed. */
export function CommentForm({
  action,
  id,
  initial,
  submitLabel,
  label = t("comments.label"),
}: {
  action: (state: CommentFormState, data: FormData) => Promise<CommentFormState>;
  id: string;
  initial?: { body: string; hasSpoilers: boolean };
  submitLabel: string;
  label?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  const error = state && !state.ok ? (state.fields?.body ?? state.message) : undefined;
  return (
    // React resets the form after each send, to these defaults: empty after a comment
    // went out, the draft again after a failure.
    <form action={formAction} className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        name="body"
        rows={3}
        maxLength={2000}
        required
        defaultValue={state?.ok ? (initial?.body ?? "") : (state?.draft ?? initial?.body)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      <FieldError id={`${id}-error`} message={error} />
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="hasSpoilers"
            defaultChecked={
              state?.ok
                ? (initial?.hasSpoilers ?? false)
                : (state?.draftSpoilers ?? initial?.hasSpoilers ?? false)
            }
            className="size-4 accent-signal"
          />
          {t("comments.spoilers")}
        </label>
        <SubmitButton className="ml-auto px-3 py-1.5">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}

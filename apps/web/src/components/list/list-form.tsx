"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { FieldError, Input, Label, Textarea } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";

/** A list's name, description, whether it's ranked and who sees it; creates a list or edits one. */
export function ListForm({
  action,
  initial,
  submitLabel,
  idPrefix = "list",
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  initial?: { title: string; description: string; ranked: boolean; isPrivate: boolean };
  submitLabel: string;
  idPrefix?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  const errors = state?.fields ?? {};
  const id = (field: string) => `${idPrefix}-${field}`;
  return (
    <form action={formAction} className="space-y-4">
      <div>
        <Label htmlFor={id("title")}>{t("lists.name")}</Label>
        <Input
          id={id("title")}
          name="title"
          defaultValue={initial?.title}
          placeholder={t("lists.namePlaceholder")}
          maxLength={80}
          required
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errors.title ? id("title-error") : undefined}
        />
        <FieldError id={id("title-error")} message={errors.title} />
      </div>
      <div>
        <Label htmlFor={id("description")}>{t("lists.description")}</Label>
        <Textarea
          id={id("description")}
          name="description"
          defaultValue={initial?.description}
          maxLength={1000}
          rows={3}
          aria-describedby={id("description-hint")}
        />
        <p id={id("description-hint")} className="mt-1 text-xs text-ink-muted">
          {t("lists.descriptionHint")}
        </p>
        <FieldError message={errors.description} />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="ranked"
          defaultChecked={initial?.ranked ?? false}
          className="size-4 accent-signal"
        />
        {t("lists.ranked")}
      </label>
      <div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="private"
            defaultChecked={initial?.isPrivate ?? false}
            aria-describedby={id("private-hint")}
            className="size-4 accent-signal"
          />
          {t("lists.private")}
        </label>
        <p id={id("private-hint")} className="mt-1 ml-6 text-xs text-ink-muted">
          {t("lists.privateHint")}
        </p>
      </div>
      <div className="flex items-center gap-4">
        <SubmitButton>{submitLabel}</SubmitButton>
        {state?.ok ? (
          <span role="status" className="text-sm font-semibold text-ink">
            {t("lists.saved")}
          </span>
        ) : state?.message && !state.fields ? (
          <span role="alert" className="text-sm text-signal-text">
            {state.message}
          </span>
        ) : null}
      </div>
    </form>
  );
}

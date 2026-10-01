"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { FieldError, Input, Label, Textarea } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";

export function ProfileForm({
  action,
  initial,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  initial: { name: string; handle: string; bio: string };
}) {
  const [state, formAction] = useActionState(action, null);
  const errors = state?.fields ?? {};
  return (
    <form action={formAction} className="space-y-4">
      <div>
        <Label htmlFor="name">{t("settings.name")}</Label>
        <Input id="name" name="name" defaultValue={initial.name} maxLength={50} required />
        <FieldError message={errors.name} />
      </div>
      <div>
        <Label htmlFor="handle">{t("settings.handle")}</Label>
        <Input
          id="handle"
          name="handle"
          defaultValue={initial.handle}
          pattern="[a-z0-9_]{3,20}"
          aria-describedby="handle-hint"
          required
        />
        <p id="handle-hint" className="mt-1 text-xs text-ink-muted">
          {t("settings.handleHint")}
        </p>
        <FieldError message={errors.handle} />
      </div>
      <div>
        <Label htmlFor="bio">{t("settings.bio")}</Label>
        <Textarea id="bio" name="bio" defaultValue={initial.bio} maxLength={300} rows={3} />
        <FieldError message={errors.bio} />
      </div>
      <div className="flex items-center gap-4">
        <SubmitButton>{t("settings.saveProfile")}</SubmitButton>
        {state?.ok ? (
          <span role="status" className="text-sm text-teal">
            {t("settings.saved")}
          </span>
        ) : null}
      </div>
    </form>
  );
}

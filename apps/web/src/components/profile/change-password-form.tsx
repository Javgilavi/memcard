"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { FieldError, Input, Label } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";

/** Changing the password: the current one, then the new one twice. */
export function ChangePasswordForm({
  action,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
}) {
  const [state, formAction] = useActionState(action, null);
  const errors = state?.fields ?? {};
  return (
    <details className="border border-line bg-surface/70 p-4">
      <summary className="cursor-pointer font-semibold">{t("account.changePasswordOpen")}</summary>
      <form action={formAction} className="mt-4 space-y-4">
        <div>
          <Label htmlFor="password-current">{t("account.currentPasswordLabel")}</Label>
          <Input
            id="password-current"
            name="current"
            type="password"
            autoComplete="current-password"
            required
          />
          <FieldError message={errors.current} />
        </div>
        <div>
          <Label htmlFor="password-next">{t("account.newPasswordLabel")}</Label>
          <Input
            id="password-next"
            name="next"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
          />
          <FieldError message={errors.next} />
        </div>
        <div>
          <Label htmlFor="password-confirm">{t("account.confirmPasswordLabel")}</Label>
          <Input
            id="password-confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
          />
          <FieldError message={errors.confirm} />
        </div>
        {state?.ok ? (
          <p role="status" className="text-sm text-ink-muted">
            {t("account.passwordChanged")}
          </p>
        ) : state?.message ? (
          <p role="alert" className="text-sm text-signal-text">
            {state.message}
          </p>
        ) : null}
        <SubmitButton>{t("account.changePasswordSubmit")}</SubmitButton>
      </form>
    </details>
  );
}

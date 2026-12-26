"use client";

import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { PasswordInput } from "../ui/password-input";
import { buttonClass, FieldError, Label } from "../ui/primitives";
import { useForm } from "../ui/use-form";

/** Sets a new password with the token from the emailed link; on success the action sends the person to sign in. */
export function ResetPasswordForm({
  action,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
}) {
  const { form, state, pending } = useForm(action);

  return (
    <form {...form} className="space-y-4">
      <div>
        <Label htmlFor="password">{t("auth.newPassword")}</Label>
        <PasswordInput
          id="password"
          name="password"
          minLength={8}
          autoComplete="new-password"
          aria-describedby="password-hint"
          required
        />
        <p id="password-hint" className="mt-1 text-xs text-ink-muted">
          {t("auth.passwordHint")}
        </p>
      </div>
      <FieldError message={state?.message} />
      <button type="submit" disabled={pending} className={buttonClass("primary", "w-full")}>
        {pending ? t("auth.working") : t("auth.resetSubmit")}
      </button>
    </form>
  );
}

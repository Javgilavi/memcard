"use client";

import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { PasswordInput } from "../ui/password-input";
import { FieldError, Input, Label } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";
import { useForm } from "../ui/use-form";

/** Changing the email address: it changes when the link sent to the new one is followed. */
export function ChangeEmailForm({
  current,
  open,
  needsPassword,
  action,
}: {
  current: string;
  /** Open from the start while the address isn't verified: it may be mistyped. */
  open: boolean;
  /** Accounts made with Steam have none. */
  needsPassword: boolean;
  action: (state: FormState, data: FormData) => Promise<FormState>;
}) {
  const { form, state, errors } = useForm(action);
  return (
    <details id="change-email" open={open} className="border border-line bg-surface/70 p-4">
      <summary className="cursor-pointer font-semibold">{t("account.changeEmailOpen")}</summary>
      <form {...form} className="mt-4 space-y-4">
        <p className="text-sm break-words text-ink-muted">
          {t("account.currentEmail", { email: current })}
        </p>
        <div>
          <Label htmlFor="new-email">{t("account.newEmailLabel")}</Label>
          <Input
            type="email"
            id="new-email"
            name="email"
            autoComplete="email"
            maxLength={254}
            required
          />
          <FieldError message={errors.email} />
        </div>
        {needsPassword ? (
          <div>
            <Label htmlFor="email-password">{t("account.passwordLabel")}</Label>
            <PasswordInput
              id="email-password"
              name="password"
              autoComplete="current-password"
              required
            />
            <FieldError message={errors.password} />
          </div>
        ) : null}
        {state?.message ? (
          <p
            role={state.ok ? "status" : "alert"}
            className={`text-sm ${state.ok ? "text-ink-muted" : "text-signal-text"}`}
          >
            {state.message}
          </p>
        ) : null}
        <SubmitButton>{t("account.changeEmailSubmit")}</SubmitButton>
      </form>
    </details>
  );
}

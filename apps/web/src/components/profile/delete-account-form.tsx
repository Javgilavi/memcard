"use client";

import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { PasswordInput } from "../ui/password-input";
import { FieldError, Input, Label } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";
import { useForm } from "../ui/use-form";

/** Deleting an account: type your handle, and your password if you have one. */
export function DeleteAccountForm({
  action,
  handle,
  needsPassword,
  canResetPassword,
  sendResetLink,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  /** Emails a reset link to the signed-in player. */
  sendResetLink: (state: FormState, data: FormData) => Promise<FormState>;
  handle: string;
  needsPassword: boolean;
  /** Password resets by email are set up, so a forgotten password isn't a dead end. */
  canResetPassword: boolean;
}) {
  const { form, errors, problem } = useForm(action);
  const link = useForm(sendResetLink);
  return (
    <details className="border border-line bg-surface/70 p-4">
      <summary className="cursor-pointer font-semibold text-signal-text">
        {t("account.deleteOpen")}
      </summary>
      <form
        {...form}
        // Asking for the link sends this form too, and leaves it as it is.
        onReset={(event) => event.preventDefault()}
        className="mt-4 space-y-4"
      >
        <p className="text-sm">{t("account.deleteWarning")}</p>
        <div>
          <Label htmlFor="delete-confirm">{t("account.confirmLabel", { handle })}</Label>
          <Input
            id="delete-confirm"
            name="confirm"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            required
          />
          <FieldError message={errors.confirm} />
        </div>
        {needsPassword ? (
          <div>
            <Label htmlFor="delete-password">{t("account.passwordLabel")}</Label>
            <PasswordInput
              id="delete-password"
              name="password"
              autoComplete="current-password"
              required
            />
            <FieldError message={errors.password} />
            {canResetPassword ? (
              link.state?.ok ? (
                <p role="status" className="mt-1 text-sm text-ink-muted">
                  {t("account.resetSent")}
                </p>
              ) : (
                <>
                  {/* Its own action on the same form; the fields above aren't needed for it. */}
                  <button
                    type="submit"
                    formAction={link.form.action}
                    formNoValidate
                    disabled={link.pending}
                    className="mt-1 inline-block py-1 text-sm text-ink-muted underline hover:text-ink"
                  >
                    {t("account.forgotPassword")}
                  </button>
                  <FieldError message={link.problem} />
                </>
              )
            ) : null}
          </div>
        ) : null}
        <FieldError message={problem} />
        <SubmitButton variant="danger" pendingLabel={t("account.deleting")}>
          {t("account.deleteSubmit")}
        </SubmitButton>
      </form>
    </details>
  );
}

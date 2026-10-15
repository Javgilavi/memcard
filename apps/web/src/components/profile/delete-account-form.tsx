"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { FieldError, Input, Label } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";

/** Deleting an account: type your handle, and your password if you have one. */
export function DeleteAccountForm({
  action,
  handle,
  needsPassword,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  handle: string;
  needsPassword: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  // Kept across a failed try (React resets the form after each submit); the password isn't.
  const [typed, setTyped] = useState("");
  const errors = state?.fields ?? {};
  return (
    <details className="border border-line bg-surface/70 p-4">
      <summary className="cursor-pointer font-semibold text-signal-text">
        {t("account.deleteOpen")}
      </summary>
      <form action={formAction} className="mt-4 space-y-4">
        <p className="text-sm">{t("account.deleteWarning")}</p>
        <div>
          <Label htmlFor="delete-confirm">{t("account.confirmLabel", { handle })}</Label>
          <Input
            id="delete-confirm"
            name="confirm"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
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
            <Input
              id="delete-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
            <FieldError message={errors.password} />
          </div>
        ) : null}
        {state && !state.ok && state.message ? (
          <p role="alert" className="text-sm text-signal-text">
            {state.message}
          </p>
        ) : null}
        <SubmitButton variant="danger" pendingLabel={t("account.deleting")}>
          {t("account.deleteSubmit")}
        </SubmitButton>
      </form>
    </details>
  );
}

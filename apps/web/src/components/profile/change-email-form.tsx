"use client";

import { useActionState } from "react";
import type { DraftState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { PasswordInput } from "../ui/password-input";
import { FieldError, Input, Label } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";

/** Changing the email address: it changes when the link sent to the new one is followed. */
export function ChangeEmailForm({
  current,
  open,
  action,
}: {
  current: string;
  /** Open from the start while the address isn't verified: it may be mistyped. */
  open: boolean;
  action: (state: DraftState, data: FormData) => Promise<DraftState>;
}) {
  const [state, formAction] = useActionState(action, null);
  const errors = state?.fields ?? {};
  return (
    <details
      id="change-email"
      open={open}
      className="scroll-mt-24 border border-line bg-surface/70 p-4"
    >
      <summary className="cursor-pointer font-semibold">{t("account.changeEmailOpen")}</summary>
      <form action={formAction} className="mt-4 space-y-4">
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
            defaultValue={state?.draft}
            maxLength={254}
            required
          />
          <FieldError message={errors.email} />
        </div>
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

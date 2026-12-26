"use client";

import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { FieldError } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";
import { useForm } from "../ui/use-form";

/** For an account that only Steam opens: the way to a password is the link that resets one. */
export function SetPassword({
  email,
  sendLink,
}: {
  email: string;
  sendLink: (state: FormState, data: FormData) => Promise<FormState>;
}) {
  const { form, state, problem } = useForm(sendLink);
  return (
    <div className="space-y-3 border border-line bg-surface/70 p-4">
      <p className="text-sm break-words">{t("steamSignIn.accountNow", { email })}</p>
      {state?.ok ? (
        <p role="status" className="text-sm text-ink-muted">
          {t("account.resetSent")}
        </p>
      ) : (
        <form {...form}>
          <SubmitButton variant="secondary">{t("steamSignIn.setPassword")}</SubmitButton>
          <FieldError message={problem} />
        </form>
      )}
    </div>
  );
}

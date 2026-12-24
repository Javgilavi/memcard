"use client";

import { useActionState } from "react";
import Link from "@/components/ui/link";
import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { buttonClass, FieldError, Input, Label } from "../ui/primitives";

/** Asks for the account's email and sends the reset link. The answer is the same whether or not the address has an account. */
export function ForgotPasswordForm({
  action,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
}) {
  const [state, formAction, pending] = useActionState(action, null);

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-3 text-4xl font-bold">{t("auth.forgotTitle")}</h1>
      {state?.ok ? (
        <p role="status" className="border border-line bg-surface p-4">
          {t("auth.forgotSent")}
        </p>
      ) : (
        <>
          <p className="mb-6 text-ink-muted">{t("auth.forgotBody")}</p>
          <form action={formAction} className="space-y-4">
            <div>
              <Label htmlFor="email">{t("auth.email")}</Label>
              <Input id="email" name="email" type="email" autoComplete="email" required />
            </div>
            <FieldError message={state?.message} />
            <button type="submit" disabled={pending} className={buttonClass("primary", "w-full")}>
              {pending ? t("auth.working") : t("auth.forgotSubmit")}
            </button>
          </form>
        </>
      )}
      <p className="mt-8 text-center text-sm">
        <Link href="/sign-in" className="font-semibold text-signal-text underline">
          {t("auth.backToSignIn")}
        </Link>
      </p>
    </div>
  );
}

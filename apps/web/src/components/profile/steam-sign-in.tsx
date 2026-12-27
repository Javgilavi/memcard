"use client";

import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import Link from "../ui/link";
import { PasswordInput } from "../ui/password-input";
import { buttonClass, FieldError, Label } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";
import { useForm } from "../ui/use-form";
import { useSend } from "../ui/use-send";

export interface SteamSignInProps {
  /** "only": there's no other way into the account. */
  now: "off" | "on" | "only";
  needsPassword: boolean;
  allow: (state: FormState, data: FormData) => Promise<FormState>;
  stop: () => Promise<FormState>;
}

/** Whether the Steam account that's connected also signs them in. */
export function SteamSignIn({ now, needsPassword, allow, stop }: SteamSignInProps) {
  const { form, errors, problem } = useForm(allow);
  const [pending, send] = useSend();
  if (now === "only")
    return (
      <p className="text-sm text-ink-muted">
        {t("steamSignIn.only")}{" "}
        <Link
          href="/settings/account#sign-in"
          className="font-semibold text-signal-text hover:underline"
        >
          {t("steamSignIn.onlyAction")}
        </Link>
      </p>
    );
  if (now === "on")
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p>{t("steamSignIn.on")}</p>
        <button
          type="button"
          disabled={pending}
          onClick={() => send(stop)}
          className={buttonClass("secondary", "px-3 py-1.5")}
        >
          {t("steamSignIn.turnOff")}
        </button>
      </div>
    );
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">{t("steamSignIn.offer")}</summary>
      <form {...form} className="mt-2 space-y-3">
        <p className="text-ink-muted">{t("steamSignIn.offerHint")}</p>
        {needsPassword ? (
          <div>
            <Label htmlFor="steam-password">{t("account.passwordLabel")}</Label>
            <PasswordInput
              id="steam-password"
              name="password"
              autoComplete="current-password"
              required
            />
            <FieldError message={errors.password} />
          </div>
        ) : null}
        <FieldError message={problem} />
        <SubmitButton variant="secondary">{t("steamSignIn.turnOn")}</SubmitButton>
      </form>
    </details>
  );
}

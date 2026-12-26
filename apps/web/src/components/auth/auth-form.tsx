"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import Link from "@/components/ui/link";
import { authClient } from "@/lib/auth-client";
import { t } from "@/lib/i18n";
import { safeNext } from "@/lib/safe-next";
import { PasswordInput } from "../ui/password-input";
import { buttonClass, FieldError, Input, Label } from "../ui/primitives";
import { Agreement } from "./agreement";
import { SteamLink } from "./steam-link";

export function AuthForm({
  mode,
  next,
  socialProviders,
  canResetPassword = false,
  notice,
}: {
  mode: "sign-in" | "sign-up";
  next?: string;
  socialProviders: ("google" | "discord")[];
  /** Shows "Forgot your password?" (only when the site can send email). */
  canResetPassword?: boolean;
  /** A confirmation shown above the form, e.g. after a password reset. */
  notice?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<AuthError | null>(null);
  const [pending, setPending] = useState(false);
  const destination = safeNext(next);
  /** Whoever comes for no page in particular starts with the games they've played. */
  const firstPage = next ? destination : "/start";
  // Set when an AI assistant sent the player here to connect it (lib/assistants.ts): the signed
  // request in the address must survive switching between sign-in and sign-up.
  const [assistantQuery, setAssistantQuery] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("sig") && params.has("ba_param")) setAssistantQuery(window.location.search);
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email"));
    const password = String(data.get("password"));
    const send = () =>
      mode === "sign-in"
        ? authClient.signIn.email({ email, password })
        : authClient.signUp.email({
            email,
            password,
            name: String(data.get("name")),
            handle: String(data.get("handle")).toLowerCase(),
          });
    // It rejects when there's no connection.
    const result = await send().catch(() => null);
    setPending(false);
    if (!result) {
      setError({ message: t("errors.offline") });
      return;
    }
    if (result.error) {
      setError(authError(result.error));
      return;
    }
    // Connecting an assistant: Better Auth answers with where the approval continues.
    const continued = result.data as { redirect?: boolean; url?: string } | null;
    if (continued?.redirect && continued.url) {
      window.location.assign(continued.url);
      return;
    }
    router.push(mode === "sign-up" ? firstPage : destination);
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-6 text-4xl font-bold">
        {mode === "sign-in" ? t("auth.signInTitle") : t("auth.signUpTitle")}
      </h1>
      {notice ? (
        <p role="status" className="mb-6 border border-line bg-surface p-3 text-sm">
          {notice}
        </p>
      ) : null}
      <div className="mb-6">
        <SteamLink
          signIn
          next={next ? destination : undefined}
          assistant={assistantQuery?.slice(1)}
          look="secondary"
          className="w-full"
        >
          {t("steamSignIn.continue")}
        </SteamLink>
        {mode === "sign-up" ? (
          <p className="mt-2 text-xs text-ink-muted">{t("steamSignIn.why")}</p>
        ) : null}
        <p className="mt-4 text-center text-sm text-ink-muted">{t("steamSignIn.orEmail")}</p>
      </div>
      <form onSubmit={onSubmit} className="space-y-4">
        {mode === "sign-up" ? (
          <>
            <div>
              <Label htmlFor="name">{t("auth.name")}</Label>
              <Input id="name" name="name" autoComplete="nickname" maxLength={50} required />
            </div>
            <div>
              <Label htmlFor="handle">{t("auth.handle")}</Label>
              <Input
                id="handle"
                name="handle"
                autoComplete="username"
                pattern="[a-zA-Z0-9_]{3,20}"
                aria-describedby="handle-hint"
                required
              />
              <p id="handle-hint" className="mt-1 text-xs text-ink-muted">
                {t("settings.handleHint")}
              </p>
            </div>
          </>
        ) : null}
        <div>
          <Label htmlFor="email">{t("auth.email")}</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div>
          <Label htmlFor="password">{t("auth.password")}</Label>
          <PasswordInput
            id="password"
            name="password"
            minLength={8}
            autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
            required
          />
          {mode === "sign-up" ? (
            <p className="mt-1 text-xs text-ink-muted">{t("auth.passwordHint")}</p>
          ) : canResetPassword ? (
            <Link
              href="/forgot-password"
              className="mt-1 inline-block py-1 text-sm font-semibold text-signal-text underline"
            >
              {t("auth.forgotLink")}
            </Link>
          ) : null}
        </div>
        <FieldError message={error?.message} />
        {error?.kind === "emailTaken" ? (
          // Most likely the player already signed up: offer the way back in.
          <p className="-mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <Link
              href={`/sign-in${assistantQuery ?? (next ? `?next=${encodeURIComponent(destination)}` : "")}`}
              className="font-semibold text-signal-text underline"
            >
              {t("auth.signInInstead")}
            </Link>
            {canResetPassword ? (
              <Link href="/forgot-password" className="font-semibold text-signal-text underline">
                {t("auth.forgotLink")}
              </Link>
            ) : null}
          </p>
        ) : null}
        {mode === "sign-up" ? <Agreement /> : null}
        <button type="submit" disabled={pending} className={buttonClass("primary", "w-full")}>
          {pending
            ? t("auth.working")
            : mode === "sign-in"
              ? t("auth.submitSignIn")
              : t("auth.submitSignUp")}
        </button>
      </form>

      {socialProviders.length > 0 ? (
        <div className="mt-6 space-y-2">
          <p className="text-center text-sm text-ink-muted">{t("auth.orContinueWith")}</p>
          {socialProviders.map((provider) => (
            <button
              key={provider}
              type="button"
              className={buttonClass("secondary", "w-full")}
              onClick={() =>
                authClient.signIn.social({
                  provider,
                  callbackURL: destination,
                  newUserCallbackURL: firstPage,
                })
              }
            >
              {t(`auth.${provider}`)}
            </button>
          ))}
        </div>
      ) : null}

      <p className="mt-8 text-center text-sm text-ink-muted">
        {mode === "sign-in" ? t("auth.noAccount") : t("auth.haveAccount")}{" "}
        <Link
          href={`${mode === "sign-in" ? "/sign-up" : "/sign-in"}${assistantQuery ?? (next ? `?next=${encodeURIComponent(destination)}` : "")}`}
          className="font-semibold text-signal-text underline"
        >
          {mode === "sign-in" ? t("nav.signUp") : t("nav.signIn")}
        </Link>
      </p>
    </div>
  );
}

interface AuthError {
  message: string;
  /** Errors that come with a way forward under the message. */
  kind?: "emailTaken";
}

/**
 * Better Auth's own errors arrive in its English ("Invalid origin"), so the
 * common ones get our wording, and say plainly what was wrong. Errors our
 * server raises (handle checks, the write limits) have no code of Better
 * Auth's and already read well; anything else shows Better Auth's own reason
 * rather than a vague "that didn't work".
 */
function authError(error: { code?: string; message?: string; status?: number }): AuthError {
  switch (error.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
    case "INVALID_PASSWORD":
    case "USER_NOT_FOUND":
      return { message: t("auth.wrongCredentials") };
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return { message: t("auth.emailTaken"), kind: "emailTaken" };
    case "PASSWORD_TOO_SHORT":
      return { message: t("auth.passwordTooShort") };
    case "PASSWORD_TOO_LONG":
      return { message: t("auth.passwordTooLong") };
    case "INVALID_EMAIL":
      return { message: t("auth.invalidEmail") };
    default:
      if (error.status === 429) return { message: t("auth.tooManyTries") };
      return { message: error.message || t("auth.genericError") };
  }
}

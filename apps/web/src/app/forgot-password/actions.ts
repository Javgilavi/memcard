"use server";

import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/actions";
import { formString } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { loadAuth } from "@/lib/session";

/**
 * Server actions, so both forms work before the page's JavaScript has loaded
 * (a form submitted early would otherwise reload with the email in the address).
 */
export async function requestResetAction(_prev: FormState, data: FormData): Promise<FormState> {
  const email = formString(data, "email") ?? "";
  try {
    const auth = await loadAuth();
    await auth.api.requestPasswordReset({
      body: { email, redirectTo: "/reset-password" },
      headers: await headers(),
    });
  } catch (error) {
    if (error instanceof APIError) return { ok: false, message: t("auth.genericError") };
    throw error;
  }
  return { ok: true };
}

/** Better Auth's error codes, in our words. */
const RESET_ERRORS: Record<string, string> = {
  INVALID_TOKEN: t("auth.resetInvalid"),
  PASSWORD_TOO_SHORT: t("auth.passwordTooShort"),
  PASSWORD_TOO_LONG: t("auth.passwordTooLong"),
};

export async function resetPasswordAction(
  token: string,
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const newPassword = typeof data.get("password") === "string" ? String(data.get("password")) : "";
  try {
    const auth = await loadAuth();
    await auth.api.resetPassword({ body: { newPassword, token }, headers: await headers() });
    // The new password ended every session, this browser's too. Its cookie would go on saying who
    // they are for some minutes, and take them to Home instead of to signing in.
    await auth.api.signOut({ headers: await headers() });
  } catch (error) {
    if (!(error instanceof APIError)) throw error;
    const code = (error.body as { code?: string } | undefined)?.code;
    return { ok: false, message: RESET_ERRORS[code ?? ""] ?? t("auth.genericError") };
  }
  redirect("/sign-in?reset=done");
}

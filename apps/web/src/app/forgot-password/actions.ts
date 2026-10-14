"use server";

import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/actions";
import { formString } from "@/lib/actions";
import { auth } from "@/lib/auth";
import { t } from "@/lib/i18n";

/**
 * Server actions, so both forms work before the page's JavaScript has loaded
 * (a form submitted early would otherwise reload with the email in the address).
 */
export async function requestResetAction(_prev: FormState, data: FormData): Promise<FormState> {
  const email = formString(data, "email") ?? "";
  try {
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

export async function resetPasswordAction(
  token: string,
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const newPassword = typeof data.get("password") === "string" ? String(data.get("password")) : "";
  try {
    await auth.api.resetPassword({ body: { newPassword, token }, headers: await headers() });
  } catch (error) {
    if (!(error instanceof APIError)) throw error;
    const invalid = (error.body as { code?: string } | undefined)?.code === "INVALID_TOKEN";
    return { ok: false, message: invalid ? t("auth.resetInvalid") : error.message };
  }
  redirect("/sign-in?reset=done");
}

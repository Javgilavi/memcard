"use server";

import { headers } from "next/headers";
import { t } from "@/lib/i18n";
import { getPendingVerification, loadAuth, requireViewer } from "@/lib/session";

/** Sends the verification email again (three an hour, counted in lib/auth.ts). */
export async function resendVerificationAction(): Promise<{ ok: boolean; message: string }> {
  await requireViewer();
  const pending = await getPendingVerification();
  if (!pending) return { ok: true, message: t("verify.doneBody") };
  try {
    const auth = await loadAuth();
    await auth.api.sendVerificationEmail({
      body: { email: pending.email },
      headers: await headers(),
    });
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 429) return { ok: false, message: t("errors.rateLimited") };
    console.error("Resending the verification email failed:", error);
    return { ok: false, message: t("errors.generic") };
  }
  return { ok: true, message: t("verify.resent") };
}

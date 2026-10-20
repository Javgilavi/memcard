import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { emailAvailable } from "@/lib/email";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { requestResetAction } from "./actions";

export const metadata: Metadata = { title: t("auth.forgotTitle"), robots: { index: false } };

export default async function ForgotPasswordPage() {
  // Without an email provider there's no way to send the link (see docs/deploy.md).
  if (!emailAvailable()) notFound();
  if (await getViewer()) redirect("/settings");
  return <ForgotPasswordForm action={requestResetAction} />;
}

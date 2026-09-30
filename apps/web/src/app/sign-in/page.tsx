import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { enabledSocialProviders } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";

export const metadata: Metadata = { title: t("auth.signInTitle") };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  if (await getViewer()) redirect("/");
  const { next } = await searchParams;
  return <AuthForm mode="sign-in" next={next} socialProviders={enabledSocialProviders} />;
}

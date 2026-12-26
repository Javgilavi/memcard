import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { getViewer } from "@/lib/session";
import { enabledSocialProviders } from "@/lib/social-providers";

export const metadata: Metadata = { title: t("auth.signUpTitle") };

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; steam?: string }>;
}) {
  if (await getViewer()) redirect("/");
  const { next, steam } = firstValues(await searchParams);
  return (
    <AuthForm
      mode="sign-up"
      next={next}
      socialProviders={enabledSocialProviders}
      notice={steam === "expired" ? t("connections.steamResult.expired") : undefined}
    />
  );
}

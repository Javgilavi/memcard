import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { emailAvailable } from "@/lib/email";
import { t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { getViewer } from "@/lib/session";
import { enabledSocialProviders } from "@/lib/social-providers";

export const metadata: Metadata = { title: t("auth.signInTitle") };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reset?: string; steam?: string }>;
}) {
  if (await getViewer()) redirect("/");
  const { next, reset, steam } = firstValues(await searchParams);
  return (
    <AuthForm
      mode="sign-in"
      next={next}
      socialProviders={enabledSocialProviders}
      canResetPassword={emailAvailable()}
      notice={
        reset === "done"
          ? t("auth.resetDone")
          : steam === "off"
            ? t("steamSignIn.off")
            : steam === "expired" || steam === "failed"
              ? t(`connections.steamResult.${steam}`)
              : undefined
      }
    />
  );
}

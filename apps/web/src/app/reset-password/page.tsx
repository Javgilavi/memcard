import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { emailAvailable } from "@/lib/email";
import { t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { resetPasswordAction } from "../forgot-password/actions";

export const metadata: Metadata = {
  title: t("auth.resetTitle"),
  robots: { index: false },
  // The address carries the reset token; don't pass it on to other sites.
  referrer: "no-referrer",
};

/**
 * Where the emailed link lands (via /api/auth/reset-password/<token>, which
 * checks the token and adds it, or `error=INVALID_TOKEN`, to this address).
 */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  if (!emailAvailable()) notFound();
  const { token, error } = firstValues(await searchParams);
  const valid = Boolean(token) && !error;
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-6 text-4xl font-bold">{t("auth.resetTitle")}</h1>
      {valid && token ? (
        <ResetPasswordForm action={resetPasswordAction.bind(null, token)} />
      ) : (
        <div className="space-y-4">
          <p role="alert">{t("auth.resetInvalid")}</p>
          <Link href="/forgot-password" className={buttonClass("primary")}>
            {t("auth.resetRequestAgain")}
          </Link>
        </div>
      )}
    </div>
  );
}

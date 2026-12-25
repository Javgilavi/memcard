import { resendVerificationAction } from "@/app/verify-email/actions";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";
import { getPendingVerification } from "@/lib/session";
import { ResendVerificationButton } from "./resend-verification-button";

/** For accounts still waiting to verify their address: what's on hold, and a way to get the email again. */
export async function VerifyEmailBanner() {
  const pending = await getPendingVerification();
  if (!pending) return null;
  return (
    <section
      aria-labelledby="verify-email-title"
      className="mx-auto mt-4 flex max-w-6xl 2xl:max-w-7xl flex-wrap items-center gap-x-6 gap-y-3 px-4"
    >
      <div className="flex w-full flex-wrap items-center gap-x-6 gap-y-3 rounded-sm border border-line bg-surface px-4 py-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 id="verify-email-title" className="text-sm font-bold">
            {t("verify.bannerTitle")}
          </h2>
          <p className="text-sm text-ink-muted">
            {t("verify.bannerBody", { email: pending.email })}{" "}
            <Link
              href="/settings/account#change-email"
              className="font-semibold text-signal-text underline hover:no-underline"
            >
              {t("verify.wrongAddress")}
            </Link>
          </p>
        </div>
        <ResendVerificationButton resend={resendVerificationAction} />
      </div>
    </section>
  );
}

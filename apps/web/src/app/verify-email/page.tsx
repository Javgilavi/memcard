import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonClass } from "@/components/ui/primitives";
import { emailAvailable } from "@/lib/email";
import { t } from "@/lib/i18n";

export const metadata: Metadata = {
  title: t("verify.doneTitle"),
  robots: { index: false },
};

/**
 * Where the emailed verification link lands, after /api/auth/verify-email has
 * checked the token (and signed the player in): with `error=…` when it couldn't.
 */
export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (!emailAvailable()) notFound();
  const { error } = await searchParams;
  return (
    <div className="mx-auto max-w-sm space-y-4">
      <h1 className="text-4xl font-bold">
        {error ? t("verify.failedTitle") : t("verify.doneTitle")}
      </h1>
      <p role={error ? "alert" : "status"}>
        {error ? t("verify.failedBody") : t("verify.doneBody")}
      </p>
      <Link href="/" className={buttonClass("primary")}>
        {t("verify.doneLink")}
      </Link>
    </div>
  );
}

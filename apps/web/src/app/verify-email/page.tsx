import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { emailAvailable } from "@/lib/email";
import { t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { getPendingVerification } from "@/lib/session";

export const metadata: Metadata = {
  title: t("verify.pageTitle"),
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
  // A bad link, or a visit while the address still waits (a link from an older email).
  const failed =
    Boolean(firstValues(await searchParams).error) || Boolean(await getPendingVerification());
  return (
    <div className="mx-auto max-w-sm space-y-4">
      <h1 className="text-4xl font-bold">
        {failed ? t("verify.failedTitle") : t("verify.doneTitle")}
      </h1>
      <p role={failed ? "alert" : "status"}>
        {failed ? t("verify.failedBody") : t("verify.doneBody")}
      </p>
      <Link href="/" className={buttonClass("primary")}>
        {t("verify.doneLink")}
      </Link>
    </div>
  );
}

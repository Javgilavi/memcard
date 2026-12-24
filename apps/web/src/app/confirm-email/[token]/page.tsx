import { readEmailChange } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/submit-button";
import { PageTransition } from "@/components/ui/transitions";
import { emailAvailable } from "@/lib/email";
import { t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { confirmEmailAction } from "./actions";

export const metadata: Metadata = {
  title: t("emailChange.title"),
  robots: { index: false },
  referrer: "no-referrer",
};

/**
 * The link sent to a new address. Opening it changes nothing (mail scanners
 * open every link); its button does.
 */
export default async function ConfirmEmailPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  if (!emailAvailable()) notFound();
  const [{ token }, { done }] = await Promise.all([params, searchParams.then(firstValues)]);
  const change = done ? null : await readEmailChange(getDb(), token);
  const [title, body] =
    done === "yes"
      ? [t("emailChange.doneTitle"), t("emailChange.doneBody")]
      : change
        ? [t("emailChange.title"), t("emailChange.askBody", { email: change.email })]
        : [t("emailChange.failedTitle"), t("emailChange.failedBody")];
  return (
    <PageTransition>
      <div className="mx-auto max-w-xl space-y-4 py-12 text-center">
        <h1 className="font-display text-3xl font-bold">{title}</h1>
        <p className="break-words text-ink-muted">{body}</p>
        <div className="flex flex-wrap justify-center gap-3">
          {change ? (
            <form action={confirmEmailAction.bind(null, token, change.email)}>
              <SubmitButton>{t("emailChange.confirm")}</SubmitButton>
            </form>
          ) : null}
          <Link href="/" className={buttonClass("secondary")}>
            {t("verify.doneLink")}
          </Link>
        </div>
      </div>
    </PageTransition>
  );
}

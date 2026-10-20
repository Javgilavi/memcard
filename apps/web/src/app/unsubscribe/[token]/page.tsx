import { setDigestPreferenceByToken } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonClass } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { digestAvailable, digestSecret, unsubscribePath } from "@/lib/digest";
import { t } from "@/lib/i18n";
import { resubscribeAction } from "./actions";

export const metadata: Metadata = {
  title: t("digest.unsubscribedTitle"),
  robots: { index: false },
  referrer: "no-referrer",
};

/**
 * The link at the bottom of every weekly email. Opening it unsubscribes, with
 * no sign-in (one click, as the law asks); a button turns it back on, in case
 * a mail app's link checker opened it. `?on=1` only shows the turned-on state.
 */
export default async function UnsubscribePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ on?: string }>;
}) {
  if (!digestAvailable()) notFound();
  const [{ token }, { on }] = await Promise.all([params, searchParams]);
  const resubscribed = on === "1";
  const valid = resubscribed
    ? true
    : await setDigestPreferenceByToken(getDb(), digestSecret(), token, false);

  const [title, body] = !valid
    ? [t("digest.badLinkTitle"), t("digest.badLinkBody")]
    : resubscribed
      ? [t("digest.resubscribedTitle"), t("digest.resubscribedBody")]
      : [t("digest.unsubscribedTitle"), t("digest.unsubscribedBody")];

  return (
    <PageTransition>
      <div className="mx-auto max-w-xl space-y-4 py-12 text-center">
        <h1 className="font-display text-3xl font-bold">{title}</h1>
        <p className="text-ink-muted">{body}</p>
        <div className="flex flex-wrap justify-center gap-3">
          {valid && !resubscribed ? (
            <form action={resubscribeAction.bind(null, token)}>
              <button type="submit" className={buttonClass("primary")}>
                {t("digest.resubscribe")}
              </button>
            </form>
          ) : null}
          {resubscribed ? (
            <Link
              href={unsubscribePath(token)}
              prefetch={false}
              className={buttonClass("secondary")}
            >
              {t("digest.unsubscribeAgain")}
            </Link>
          ) : null}
          <Link href="/" className={buttonClass("secondary")}>
            {t("digest.home")}
          </Link>
        </div>
      </div>
    </PageTransition>
  );
}

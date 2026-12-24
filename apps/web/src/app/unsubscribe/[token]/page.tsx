import { readDigestUnsubscribeToken } from "@memcard/core";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { digestAvailable, digestSecrets } from "@/lib/digest";
import { t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { setWeeklyEmailByTokenAction } from "./actions";

export const metadata: Metadata = {
  title: t("digest.settingsTitle"),
  robots: { index: false },
  referrer: "no-referrer",
};

/**
 * The link at the bottom of every weekly email, no sign-in needed. Opening it
 * changes nothing (mail scanners open every link); its one button does.
 */
export default async function UnsubscribePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  if (!digestAvailable()) notFound();
  const [{ token }, { done }] = await Promise.all([params, searchParams.then(firstValues)]);
  const valid = done !== "invalid" && readDigestUnsubscribeToken(digestSecrets(), token) !== null;

  const state = !valid ? "invalid" : done === "off" ? "off" : done === "on" ? "on" : "ask";
  const copy = {
    invalid: [t("digest.badLinkTitle"), t("digest.badLinkBody")],
    ask: [t("digest.unsubscribeTitle"), t("digest.unsubscribeBody")],
    off: [t("digest.unsubscribedTitle"), t("digest.unsubscribedBody")],
    on: [t("digest.resubscribedTitle"), t("digest.resubscribedBody")],
  }[state];
  // Off after asking or turning back on; on again after unsubscribing.
  const button =
    state === "invalid"
      ? null
      : state === "off"
        ? { weekly: true, label: t("digest.resubscribe"), variant: "secondary" as const }
        : {
            weekly: false,
            label: state === "on" ? t("digest.unsubscribeAgain") : t("digest.unsubscribe"),
            variant: "primary" as const,
          };

  return (
    <PageTransition>
      <div className="mx-auto max-w-xl space-y-4 py-12 text-center">
        <h1 className="font-display text-3xl font-bold">{copy[0]}</h1>
        <p className="text-ink-muted">{copy[1]}</p>
        <div className="flex flex-wrap justify-center gap-3">
          {button ? (
            <form action={setWeeklyEmailByTokenAction.bind(null, token, button.weekly)}>
              <button type="submit" className={buttonClass(button.variant)}>
                {button.label}
              </button>
            </form>
          ) : null}
          <Link href="/" className={buttonClass("secondary")}>
            {t("digest.home")}
          </Link>
        </div>
      </div>
    </PageTransition>
  );
}

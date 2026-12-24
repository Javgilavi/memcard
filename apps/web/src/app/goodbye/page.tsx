import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("account.goodbyeTitle"), robots: { index: false } };

/** Where a deleted account lands. */
export default function GoodbyePage() {
  return (
    <PageTransition>
      <div className="mx-auto max-w-xl space-y-4 py-12 text-center">
        <h1 className="font-display text-3xl font-bold">{t("account.goodbyeTitle")}</h1>
        <p className="text-ink-muted">{t("account.goodbyeBody")}</p>
        <Link href="/" className={buttonClass("secondary")}>
          {t("account.goodbyeHome")}
        </Link>
      </div>
    </PageTransition>
  );
}

"use client";

import { buttonClass } from "@/components/ui/primitives";
import { t } from "@/lib/i18n";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="py-16 text-center">
      <h1 className="text-4xl font-bold">{t("errors.errorTitle")}</h1>
      <p className="mt-3 text-ink-muted">{t("errors.errorBody")}</p>
      <button type="button" onClick={reset} className={buttonClass("secondary", "mt-6")}>
        {t("errors.retry")}
      </button>
    </div>
  );
}

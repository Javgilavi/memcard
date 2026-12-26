"use client";

import { buttonClass } from "@/components/ui/primitives";
import { t } from "@/lib/i18n";
import { install, useInstall } from "./offer";

/** Installs memcard at once where the browser can. The steps by hand are on the page for the rest. */
export function InstallNow() {
  const state = useInstall();
  if (state === "unknown") return null;
  if (state === "offered")
    return (
      <button type="button" onClick={install} className={buttonClass("primary", "px-5 py-3")}>
        {t("install.button")}
      </button>
    );
  return (
    <p role="status" className="border-l-4 border-teal bg-surface px-4 py-3 font-semibold">
      {t(`install.${state}`)}
    </p>
  );
}

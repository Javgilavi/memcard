import type { ReactNode } from "react";
import { SettingsTabs } from "@/components/profile/settings-tabs";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";

/** Settings in four short pages. Each asks visitors to sign in, and brings them back to itself. */
export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const viewer = await getViewer();
  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <header className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-4xl font-bold">{t("settings.title")}</h1>
          {viewer ? (
            <Link
              href={`/u/${viewer.handle}`}
              className="text-sm font-semibold text-signal-text hover:underline"
            >
              {t("settings.viewProfile")} →
            </Link>
          ) : null}
        </div>
        <SettingsTabs />
      </header>
      {children}
    </div>
  );
}

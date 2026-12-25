import type { Metadata } from "next";
import { ImportFlow } from "@/components/profile/import-flow";
import Link from "@/components/ui/link";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { chooseImportGameAction, importAction, previewImportAction } from "./actions";

export const metadata: Metadata = { title: t("import.title"), robots: { index: false } };

/** Bring a games list from another tracker or a spreadsheet. */
export default async function ImportPage() {
  const viewer = await requireViewer("/settings/import");
  return (
    <PageTransition>
      <div className="mx-auto max-w-2xl space-y-6">
        <Link href="/settings/connections" className="text-sm text-ink-muted hover:text-ink">
          ← {t("settings.title")}
        </Link>
        <h1 className="text-4xl font-bold">{t("import.title")}</h1>
        <div className="space-y-2 text-ink-muted">
          <p>{t("import.intro")}</p>
          <p>{t("import.columns")}</p>
          <p>{t("import.safe")}</p>
        </div>
        <ImportFlow
          previewAction={previewImportAction}
          importAction={importAction}
          chooseGameAction={chooseImportGameAction}
          handle={viewer.handle}
        />
      </div>
    </PageTransition>
  );
}

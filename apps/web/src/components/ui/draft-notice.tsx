import { t } from "@/lib/i18n";
import type { Draft } from "./use-form";

/** Over a form with a draft: why there's something in it, and a way to start again. */
export function DraftNotice({ draft }: { draft: Draft }) {
  if (!draft.found) return null;
  return (
    <p
      role="status"
      className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-l-4 border-amber pl-3 text-sm"
    >
      {t("drafts.found")}
      <button
        type="button"
        onClick={draft.discard}
        className="min-h-6 text-ink-muted underline hover:text-ink"
      >
        {t("drafts.discard")}
      </button>
    </p>
  );
}

import Link from "@/components/ui/link";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { getViewerSuspension } from "@/lib/session";

/** For a player whose account is suspended: until when, what still works, and the way to appeal. */
export async function SuspendedBanner() {
  const suspension = await getViewerSuspension();
  if (!suspension) return null;
  return (
    <section
      aria-labelledby="suspended-title"
      className="mx-auto mt-4 max-w-6xl px-4 2xl:max-w-7xl"
    >
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-sm border border-signal bg-surface px-4 py-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 id="suspended-title" className="text-sm font-bold">
            {suspension.until
              ? t("decision.bannerUntil", { until: formatDate(suspension.until) })
              : t("decision.bannerOpen")}
          </h2>
          <p className="text-sm text-ink-muted">{t("decision.bannerBody")}</p>
        </div>
        <Link
          href={`/notifications/${suspension.noticeId}`}
          className="text-sm font-semibold text-signal-text underline hover:no-underline"
        >
          {t("decision.bannerLink")}
        </Link>
      </div>
    </section>
  );
}

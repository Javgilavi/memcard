import { TabNav } from "@/components/ui/tab-nav";
import { t } from "@/lib/i18n";

/** Three ways to look at a diary: what they played, when they played it, and how much they liked it. */
export function DiaryViews({
  handle,
  active,
}: {
  handle: string;
  active: "saves" | "sessions" | "ratings";
}) {
  const base = `/u/${encodeURIComponent(handle)}`;
  // The ratings are a page to share, without the profile's header above it.
  const elsewhere = active === "ratings";
  return (
    <div className="mb-6">
      <TabNav
        label={t("sessions.views")}
        variant="pill"
        items={[
          {
            href: `${base}/diary`,
            label: t("sessions.viewSaves"),
            active: active === "saves",
            fromTop: elsewhere,
          },
          {
            href: `${base}/diary?view=sessions`,
            label: t("sessions.viewSessions"),
            active: active === "sessions",
            fromTop: elsewhere,
          },
          {
            href: `${base}/ratings`,
            label: t("ratings.view"),
            active: active === "ratings",
            fromTop: !elsewhere,
          },
        ]}
      />
    </div>
  );
}

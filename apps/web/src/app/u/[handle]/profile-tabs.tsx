"use client";

import { usePathname } from "next/navigation";
import { TabNav } from "@/components/ui/tab-nav";
import { t } from "@/lib/i18n";

/** Profile sections as tabs; the active one follows the URL. */
export function ProfileTabs({ handle }: { handle: string }) {
  const pathname = usePathname();
  const base = `/u/${handle}`;
  const tabs = [
    { href: base, label: t("nav.profile") },
    { href: `${base}/diary`, label: t("nav.diary") },
    { href: `${base}/queue`, label: t("nav.queue") },
    { href: `${base}/stats`, label: t("nav.stats") },
    { href: `${base}/wrapped`, label: t("wrapped.tab") },
  ];
  return (
    <TabNav
      label={t("profile.sections")}
      items={tabs.map((tab) => ({
        ...tab,
        active: tab.href === base ? pathname === base : pathname.startsWith(tab.href),
      }))}
    />
  );
}

"use client";

import { usePathname } from "next/navigation";
import { TabNav } from "@/components/ui/tab-nav";
import { t } from "@/lib/i18n";

/** Settings' pages as tabs; the active one follows the URL. */
export function SettingsTabs() {
  const pathname = usePathname();
  const pages = [
    { href: "/settings", label: t("settings.tabs.profile") },
    { href: "/settings/connections", label: t("settings.tabs.connections") },
    { href: "/settings/notifications", label: t("settings.tabs.notifications") },
    { href: "/settings/account", label: t("settings.tabs.account") },
  ];
  return (
    <TabNav
      compact
      label={t("settings.sections")}
      items={pages.map((page) => ({ ...page, active: page.href === pathname }))}
    />
  );
}

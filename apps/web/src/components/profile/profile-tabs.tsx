"use client";

import { usePathname } from "next/navigation";
import { TabNav } from "@/components/ui/tab-nav";
import { t } from "@/lib/i18n";

/** Profile sections as tabs; the active one follows the URL. */
export function ProfileTabs({ handle, lists }: { handle: string; lists: boolean }) {
  const pathname = usePathname();
  const base = `/u/${handle}`;
  // The ratings are another way to look at the diary, though they open as a page of their own.
  const here = pathname === `${base}/ratings` ? `${base}/diary` : pathname;
  const tabs = [
    { href: base, label: t("nav.profile") },
    { href: `${base}/diary`, label: t("nav.diary") },
    { href: `${base}/queue`, label: t("nav.queue") },
    ...(lists ? [{ href: `${base}/shelves`, label: t("lists.tab") }] : []),
    { href: `${base}/stats`, label: t("nav.stats") },
    // Without the profile's header above it, so it opens from its top.
    { href: `${base}/wrapped`, label: t("wrapped.tab"), fromTop: true },
  ];
  return (
    <TabNav
      label={t("profile.sections")}
      items={tabs.map((tab) => ({
        ...tab,
        active: tab.href === base ? here === base : here.startsWith(tab.href),
      }))}
    />
  );
}

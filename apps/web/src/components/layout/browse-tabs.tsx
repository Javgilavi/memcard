import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { TabNav } from "../ui/tab-nav";

/**
 * Browse's parts, on top of each: the catalogue, the release calendar, shelves players put together,
 * games to tick, and your picks.
 */
export async function BrowseTabs({
  active,
}: {
  active: "games" | "releases" | "shelves" | "checklists" | "forYou";
}) {
  // Nothing personal for visitors, who share one copy of each page.
  const viewer = await getViewer();
  const items = [
    { href: "/games", label: t("browse.games"), active: active === "games" },
    { href: "/releases", label: t("browse.releases"), active: active === "releases" },
    ...(socialAvailable()
      ? [{ href: "/shelves", label: t("browse.shelves"), active: active === "shelves" }]
      : []),
    { href: "/checklists", label: t("browse.checklists"), active: active === "checklists" },
    ...(viewer
      ? [{ href: "/for-you", label: t("forYou.title"), active: active === "forYou" }]
      : []),
  ];
  return <TabNav label={t("browse.sections")} items={items} />;
}

import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { TabNav } from "../ui/tab-nav";

/** Browse's parts, on top of each: the catalogue, shelves players put together, and your picks. */
export async function BrowseTabs({ active }: { active: "games" | "shelves" | "forYou" }) {
  // Nothing personal for visitors, who share one copy of each page.
  const viewer = await getViewer();
  const items = [
    { href: "/games", label: t("browse.games"), active: active === "games" },
    ...(socialAvailable()
      ? [{ href: "/shelves", label: t("browse.shelves"), active: active === "shelves" }]
      : []),
    ...(viewer
      ? [{ href: "/for-you", label: t("forYou.title"), active: active === "forYou" }]
      : []),
  ];
  return items.length > 1 ? <TabNav label={t("browse.sections")} items={items} /> : null;
}

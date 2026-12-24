import { t } from "@/lib/i18n";
import { socialAvailable } from "@/lib/social-availability";
import { TabNav } from "../ui/tab-nav";

/** Browse's two halves, on top of each: the catalogue, and shelves players put together. */
export function BrowseTabs({ active }: { active: "games" | "shelves" }) {
  if (!socialAvailable()) return null;
  return (
    <TabNav
      label={t("browse.sections")}
      items={[
        { href: "/games", label: t("browse.games"), active: active === "games" },
        { href: "/shelves", label: t("browse.shelves"), active: active === "shelves" },
      ]}
    />
  );
}

import type { MetadataRoute } from "next";
import { dailyAvailable } from "@/lib/daily-availability";
import { t } from "@/lib/i18n";

/**
 * Makes memcard installable: "Add to Home Screen" gets the card icon and opens
 * full screen, without the browser's address bar. Colours match --paper.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: t("brand.name"),
    short_name: t("brand.name"),
    description: t("app.description"),
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f4efe6",
    theme_color: "#f4efe6",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    // On Android, memcard is among the apps to share a game's page with.
    share_target: {
      action: "/search",
      method: "GET",
      params: { title: "title", text: "q", url: "url" },
    },
    shortcuts: [
      { name: t("app.shortcutPlaying"), url: "/playing" },
      ...(dailyAvailable() ? [{ name: t("app.shortcutDaily"), url: "/daily" }] : []),
      // Android shows the first three.
      { name: t("app.shortcutSearch"), url: "/search" },
      { name: t("app.shortcutBrowse"), url: "/games" },
    ],
  };
}

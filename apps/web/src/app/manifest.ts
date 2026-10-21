import type { MetadataRoute } from "next";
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
    // ?v= changes with the artwork: installed apps (Android) refresh their icon when its address changes.
    icons: [
      { src: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png?v=2", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/icon-maskable-512.png?v=2",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      { name: t("app.shortcutBrowse"), url: "/games" },
      { name: t("app.shortcutSearch"), url: "/search" },
    ],
  };
}

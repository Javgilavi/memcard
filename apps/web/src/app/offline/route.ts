import { t } from "@/lib/i18n";
import { escapeHtml, standalonePage } from "@/lib/standalone-page";

// Built once at deploy time; the service worker (public/sw.js) stores it and
// shows it when a page can't load without a connection.
export const dynamic = "force-static";

/**
 * It renders with nothing but itself in the cache. Retrying reloads the address the visitor asked
 * for, and it does so on its own when the connection comes back.
 */
export const GET = () =>
  standalonePage({
    heading: t("app.offlineTitle"),
    body: t("app.offlineBody"),
    button: `<button type="button" onclick="location.reload()">${escapeHtml(t("app.offlineRetry"))}</button>`,
    script: `addEventListener("online", () => location.reload());`,
  });

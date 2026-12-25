import "server-only";
import { getDb } from "@memcard/db";
import { after } from "next/server";

/**
 * Reads the visitor's own Steam and League accounts again once the page is sent, if it's been a
 * while: what they just played is there next time they look.
 */
export function refreshAccountsAfter(userId: string) {
  after(async () => {
    try {
      // Loaded after the page is sent, which doesn't wait for what talks to Steam and Riot.
      const [{ refreshAccounts }, { syncConfig }] = await Promise.all([
        import("@memcard/integrations"),
        import("./integrations"),
      ]);
      await refreshAccounts(getDb(), userId, syncConfig());
    } catch (error) {
      console.error("[accounts-refresh]", error);
    }
  });
}

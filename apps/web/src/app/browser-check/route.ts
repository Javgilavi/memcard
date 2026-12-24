import { t } from "@/lib/i18n";
import { escapeHtml, standalonePage } from "@/lib/standalone-page";

// Built once at deploy time, so answering with it runs nothing.
export const dynamic = "force-static";

/**
 * What a page load gets in place of the page when it looks like no browser made it (which ones:
 * lib/crawlers.ts and `POSING_AS_A_CLICK` in next.config.ts). The address stays the one asked for.
 *
 * A browser runs the script: it leaves a cookie saying so and asks again, which takes a moment and
 * happens once per visit. Where cookies are off, or didn't help, it asks with a form instead, which
 * is always let through; without scripts, that form is the button. So nobody is ever stuck here.
 */
export const GET = () =>
  standalonePage({
    heading: t("app.checkTitle"),
    body: t("app.checkBody"),
    button: `<form method="post"><button>${escapeHtml(t("app.checkButton"))}</button></form>`,
    script: `
const passed = () => /(^|; )memcard-browser=1/.test(document.cookie);
const before = passed();
document.cookie = "memcard-browser=1; path=/; samesite=lax";
if (location.pathname === "/browser-check") location.replace("/");
else if (passed() && !before) location.reload();
else document.forms[0].submit();
`,
    // Only seen by someone who has to press the button.
    style:
      "  main { animation: appear 0.2s 1s both; }\n  @keyframes appear { from { opacity: 0; } }\n",
  });

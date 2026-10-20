"use client";

import { t } from "@/lib/i18n";
import { buttonClass } from "./primitives";
import { useToast } from "./toast";

/**
 * Opens the phone's share sheet (WhatsApp, Discord, Messages…) with this
 * page's link; where there's no share sheet, copies the link instead. The
 * link unfurls into the page's share card (its opengraph-image).
 */
export function ShareButton({
  path,
  text,
  label = t("share.button"),
}: {
  path: string;
  text: string;
  /** The visible label, when "Share" alone would be ambiguous on the page. */
  label?: string;
}) {
  const toast = useToast();

  async function share() {
    const url = new URL(path, window.location.origin).toString();
    if (navigator.share) {
      try {
        await navigator.share({ title: text, text, url });
        return;
      } catch (error) {
        // Closing the share sheet isn't a failure; anything else falls back to copying.
        if ((error as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast(t("share.copied"));
    } catch {
      toast(t("share.failed"), "error");
    }
  }

  return (
    <button type="button" onClick={share} className={buttonClass("secondary", "px-3 py-1.5")}>
      <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true" fill="currentColor">
        <path d="M8 1.5 4.5 5h2.75v5.5h1.5V5h2.75L8 1.5ZM2.5 8v5.5a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V8H12v5H4V8H2.5Z" />
      </svg>
      {label}
    </button>
  );
}

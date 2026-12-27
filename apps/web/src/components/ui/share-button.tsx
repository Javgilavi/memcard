"use client";

import { useRef } from "react";
import { t } from "@/lib/i18n";
import { buttonClass } from "./primitives";
import { useToast } from "./toast";

/** How long a tap waits for the card before sharing the plain link instead. */
const CARD_WAIT_MS = 2500;

/**
 * Opens the phone's share sheet (WhatsApp, Discord, Messages…). Where the
 * phone can share files, it sends the page's share card (its opengraph-image)
 * as a picture, with the line and link as its caption, so the sheet previews
 * the card and chats show it whole instead of a cropped thumbnail. Otherwise
 * it shares the link, which unfurls into the same card; with no share sheet
 * at all, it copies the link.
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
  // Fetched when a finger or pointer comes near, so the card is usually ready by the tap.
  const card = useRef<Promise<File | null> | null>(null);

  function loadCard() {
    if (!card.current && typeof navigator.canShare === "function") {
      card.current = fetch(`${path.split(/[?#]/)[0]}/opengraph-image`)
        .then(async (response) => {
          if (!response.ok) return null;
          const file = new File([await response.blob()], "memcard.png", { type: "image/png" });
          return navigator.canShare({ files: [file] }) ? file : null;
        })
        .catch(() => null);
    }
    return card.current;
  }

  async function share() {
    const url = new URL(path, window.location.origin).toString();
    if (navigator.share) {
      const file = await Promise.race([
        loadCard() ?? Promise.resolve(null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), CARD_WAIT_MS)),
      ]);
      // The card with a caption first; then the bare link (the title is the line, so the
      // sheet doesn't show it twice).
      const attempts: ShareData[] = [
        ...(file ? [{ files: [file], title: text, text: `${text}\n${url}` }] : []),
        { title: text, url },
      ];
      for (const data of attempts) {
        try {
          await navigator.share(data);
          return;
        } catch (error) {
          // Closing the share sheet isn't a failure; anything else tries the next way.
          if ((error as Error).name === "AbortError") return;
        }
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
    <button
      type="button"
      onClick={share}
      onPointerEnter={loadCard}
      onPointerDown={loadCard}
      onFocus={loadCard}
      className={buttonClass("secondary", "px-3 py-1.5")}
    >
      <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true" fill="currentColor">
        <path d="M8 1.5 4.5 5h2.75v5.5h1.5V5h2.75L8 1.5ZM2.5 8v5.5a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V8H12v5H4V8H2.5Z" />
      </svg>
      {label}
    </button>
  );
}

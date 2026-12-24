"use client";

import { useState } from "react";
import { hideDailyBannerAction } from "@/app/daily/actions";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";

/**
 * Today's puzzle, on Home: shown until the player finishes it or closes this
 * for the day (the page leaves it out after that; see app/page.tsx). Closing is
 * a form, so it works before the page's script has loaded too.
 */
export function DailyBanner({ day }: { day: string }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;

  return (
    <section
      aria-label={t("nav.daily")}
      className="daily-banner notch relative flex items-center gap-3 border border-line bg-surface py-3 pr-11 pl-3 sm:gap-4 sm:pl-4"
    >
      <span aria-hidden="true" className="daily-banner-block font-game">
        ?
      </span>
      <p className="min-w-0 flex-1 text-sm leading-snug">
        <span className="block font-bold">{t("home.dailyTitle")}</span>
        <span className="block text-ink-muted">{t("home.dailyBody")}</span>
      </p>
      <Link href="/daily" className={buttonClass("primary", "shrink-0 px-3 py-1.5")}>
        {t("home.dailyPlay")}
      </Link>
      <form
        action={hideDailyBannerAction.bind(null, day)}
        onSubmit={() => setOpen(false)}
        className="absolute top-1/2 right-1.5 -translate-y-1/2"
      >
        <button
          type="submit"
          aria-label={t("home.dailyClose")}
          className="grid size-9 place-items-center text-ink-muted hover:text-ink"
        >
          <svg
            viewBox="0 0 16 16"
            className="size-4"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          >
            <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
          </svg>
        </button>
      </form>
    </section>
  );
}

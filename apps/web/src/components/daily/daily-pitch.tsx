"use client";

import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { useHere } from "@/components/ui/use-hash";
import { t } from "@/lib/i18n";

const TODAY = "/daily";

/** This page with its challenge, if there is one. Tomorrow's only exists for visitors: today's. */
function useWayBack() {
  const here = useHere(TODAY);
  const [, day] = /^\/daily\/([\d-]+)/.exec(here) ?? [];
  return day && day > new Date().toISOString().slice(0, 10) ? TODAY : here;
}

/**
 * What someone who plays without an account would get with one. They come back to the puzzle they
 * were at, and to the friend who challenged them. The page itself only says `/daily`: written out,
 * every day would have its own address to sign up, and crawlers follow every address they find.
 */
export function DailyPitch() {
  const next = encodeURIComponent(useWayBack());
  return (
    <section
      aria-labelledby="daily-pitch"
      className="notch border border-line bg-surface px-6 py-8 sm:px-10"
    >
      <h2 id="daily-pitch" className="text-2xl font-bold">
        {t("daily.pitchTitle")}
      </h2>
      <p className="mt-2 text-ink-muted">{t("daily.pitchBody")}</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href={`/sign-up?next=${next}`} className={buttonClass("primary")}>
          {t("home.pitchCta")}
        </Link>
        <Link href={`/sign-in?next=${next}`} className={buttonClass("secondary")}>
          {t("home.pitchSignIn")}
        </Link>
      </div>
    </section>
  );
}

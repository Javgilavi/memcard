import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { t } from "@/lib/i18n";

/** What someone who plays without an account would get with one. */
export function DailyPitch() {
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
        <Link href="/sign-up?next=/daily" className={buttonClass("primary")}>
          {t("home.pitchCta")}
        </Link>
        <Link href="/sign-in?next=/daily" className={buttonClass("secondary")}>
          {t("home.pitchSignIn")}
        </Link>
      </div>
    </section>
  );
}

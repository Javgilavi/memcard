import { calendarPath } from "@/lib/feeds";
import { t, tn } from "@/lib/i18n";
import { absoluteUrl } from "@/lib/site";
import { CopyText } from "../ui/copy-text";
import { buttonClass } from "../ui/primitives";

/**
 * The days of the games a player waits for, in the calendar they use every day. Folded on their
 * wishlist, where there's something to put in it.
 */
export function WishCalendar({ handle, days }: { handle: string; days: number }) {
  const address = absoluteUrl(calendarPath(handle));
  return (
    <details className="group border-l-2 border-line pl-3 text-sm">
      <summary className="cursor-pointer py-1.5 font-semibold hover:text-signal-text">
        {t("feeds.calendar")}
      </summary>
      <div className="max-w-xl space-y-4 pt-2 pb-1">
        <p className="text-ink-muted">{tn("feeds.calendarLead", days)}</p>
        <div className="space-y-2">
          <h3 className="font-semibold">{t("feeds.apple")}</h3>
          <a href={address.replace(/^https?:/, "webcal:")} className={buttonClass("secondary")}>
            {t("feeds.appleOpen")}
          </a>
        </div>
        <div className="space-y-2">
          <h3 className="font-semibold">{t("feeds.google")}</h3>
          <p className="text-ink-muted">{t("feeds.googleHint")}</p>
          <CopyText text={address} label={t("feeds.calendarAddress")} rows={2} />
        </div>
      </div>
    </details>
  );
}

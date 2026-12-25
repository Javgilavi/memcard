import Link from "@/components/ui/link";
import { t, tn } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";

/** Tells a player how many of the games they played have no rating, and leads to /rate. */
export function RateNudge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <aside className="notch flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border border-dashed border-line bg-surface px-4 py-3 sm:px-5">
      <p className="min-w-0 flex-[1_1_14rem] text-sm leading-snug">
        <span className="block font-bold">{tn("rate.nudge", count)}</span>
        <span className="block text-ink-muted">{t("rate.nudgeBody")}</span>
      </p>
      <Link href="/rate" className={buttonClass("primary", "px-3 py-1.5")}>
        {tn("rate.nudgeAction", count)}
      </Link>
    </aside>
  );
}

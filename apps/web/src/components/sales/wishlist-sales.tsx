import type { ReactNode } from "react";
import { countryName } from "@/lib/countries";
import { t, tn } from "@/lib/i18n";
import Link from "../ui/link";

const linkClass = "font-semibold text-signal-text underline hover:no-underline";

/**
 * Over a player's own wishlist: how many of its games are on sale and until when, or the offer to
 * look (`offer` is the button) while they haven't asked for it.
 */
export function WishlistSales({
  country,
  offer,
  onSale,
  until,
  waiting,
  only,
  href,
}: {
  /** Whose prices: the one they chose, or the one to start with. */
  country: string;
  offer?: ReactNode;
  onSale: number;
  /** When they all end, if it's the same day. */
  until: string | null;
  /** Steam hasn't answered yet. */
  waiting: boolean;
  /** Only those are shown now. */
  only: boolean;
  /** To see only those, or everything again. */
  href: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-l-2 border-line pl-3 text-sm">
      <p className="min-w-52 flex-1 text-ink-muted">
        {offer ? (
          t("sales.offer")
        ) : waiting ? (
          t("sales.waiting")
        ) : onSale === 0 ? (
          t("sales.none")
        ) : (
          <>
            <span className="font-semibold text-ink">
              {only
                ? until
                  ? t("sales.filteredUntil", { date: until })
                  : t("sales.filtered")
                : until
                  ? tn("sales.someUntil", onSale, { date: until })
                  : tn("sales.some", onSale)}
            </span>{" "}
            <Link href={href} className={linkClass}>
              {only ? t("sales.seeAll") : tn("sales.see", onSale)}
            </Link>
          </>
        )}
      </p>
      {offer}
      <p className="font-mono text-xs text-ink-muted">
        {t("sales.prices", { country: countryName(country) })}{" "}
        <Link href="/settings/notifications#sales" className={linkClass}>
          {t("sales.change")}
        </Link>
      </p>
    </div>
  );
}

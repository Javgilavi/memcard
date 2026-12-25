import type { Sale } from "@memcard/core";
import { formatDay } from "@/lib/format";
import { t } from "@/lib/i18n";
import { describeSale } from "@/lib/sale-text";

/** "−75% 24,99€ 6,24€". Its words go beside it, for those who can't see what's struck out. */
function Price({ sale: { price, fullPrice, discount } }: { sale: Sale }) {
  return (
    <span aria-hidden="true" className="inline-flex flex-wrap items-baseline gap-x-1.5">
      {discount ? (
        <span className="rounded-sm bg-signal px-1 font-bold text-on-signal">−{discount}%</span>
      ) : null}
      <s className="text-ink-muted">{fullPrice}</s>
      <span className="font-bold">{price}</span>
    </span>
  );
}

/** What a game on sale costs, under its card. */
export function SaleTag({ sale }: { sale: Sale }) {
  const words = describeSale(sale);
  return (
    <p className="mt-1.5 text-center font-mono text-xs" title={words}>
      <span className="sr-only">{words}</span>
      <Price sale={sale} />
    </p>
  );
}

/** The same over the stores of its page. */
export function SaleLine({ sale }: { sale: Sale }) {
  return (
    <p className="mb-3 flex flex-wrap items-baseline gap-x-2 font-mono text-sm">
      <span className="sr-only">
        {t("sales.onSteam")}. {describeSale(sale)}
      </span>
      <Price sale={sale} />
      <span aria-hidden="true" className="text-ink-muted">
        {sale.until ? t("sales.steamUntil", { date: formatDay(sale.until) }) : t("sales.steam")}
      </span>
    </p>
  );
}

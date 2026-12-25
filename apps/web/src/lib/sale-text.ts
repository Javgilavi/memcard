import type { Sale } from "@memcard/core";
import { formatDay } from "./format";
import { t } from "./i18n";

/** "4 January", when all of these sales end that day. */
export function sharedEnd(sales: Pick<Sale, "until">[]) {
  const days = new Set(sales.map(({ until }) => until && formatDay(until)));
  return days.size === 1 ? ([...days][0] ?? null) : null;
}

/** "6,24€ instead of 24,99€, until 4 January". */
export const describePrice = ({ price, fullPrice, until }: Sale) =>
  until
    ? t("sales.costsUntil", { price, fullPrice, date: formatDay(until) })
    : t("sales.costs", { price, fullPrice });

/** With how much less that is, when Steam says it: "75% off: 6,24€ instead of…". */
export function describeSale(sale: Sale) {
  const price = describePrice(sale);
  return sale.discount
    ? t("sales.off", { discount: sale.discount, price })
    : t("sales.onSale", { price });
}

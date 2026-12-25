import { type SteamItem, SteamStoreClient } from "./client.ts";

/** A game that's on sale on Steam in some country, as core/sales.ts asks for it. */
export interface SteamSale {
  /** Now and usually, the way Steam writes it there: "6,24€". */
  price: string;
  fullPrice: string;
  /** In percent. Null when Steam's own pages leave it out: it cost as little not long ago. */
  discount: number | null;
  until: Date | null;
}

/** The sale a game is in, if any, for the cheapest way to buy it by itself or with others. */
export function saleOf({ best_purchase_option: option }: SteamItem): SteamSale | null {
  // Without a sale of their own, bundles are always cheaper than their games one by one.
  const sales = option?.active_discounts ?? [];
  if (!option || sales.length === 0) return null;
  if (option.recurrence_info || option.price_cannot_be_displayed_as_discount) return null;
  const { formatted_final_price: price, formatted_original_price: fullPrice } = option;
  if (!price || !fullPrice || !option.discount_pct) return null;
  const hidden = option.should_suppress_discount_pct || option.hide_discount_pct_for_compliance;
  const ends = sales.flatMap(({ discount_end_date: end }) => end || []);
  return {
    price,
    fullPrice,
    discount: hidden ? null : option.discount_pct,
    // The first of them to end changes the price.
    until: ends.length > 0 ? new Date(Math.min(...ends) * 1000) : null,
  };
}

/** Which of these games, by their app ids, are on sale on Steam in a country ("ES"). */
export async function steamSales(
  appIds: number[],
  country: string,
  client = new SteamStoreClient(),
): Promise<Map<number, SteamSale>> {
  const found = new Map<number, SteamSale>();
  for (const item of await client.getPrices(appIds, country)) {
    const sale = saleOf(item);
    if (sale) found.set(item.appid, sale);
  }
  return found;
}

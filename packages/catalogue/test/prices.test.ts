import { describe, expect, it } from "vitest";
import { type SteamItem, SteamStoreClient, saleOf, steamSales } from "../src/index.ts";
import { item } from "./steam-fixtures.ts";

const end = Date.parse("2027-01-04T18:00:00Z") / 1000;
const winterSale = {
  formatted_final_price: "6,24€",
  formatted_original_price: "24,99€",
  discount_pct: 75,
  active_discounts: [{ discount_description: "#discount_special", discount_end_date: end }],
};
const sold = (best_purchase_option: SteamItem["best_purchase_option"]) =>
  saleOf(item(1, { best_purchase_option }));

describe("a game's sale, by Steam", () => {
  it("says what it costs, how much less that is and until when", () => {
    expect(sold(winterSale)).toEqual({
      price: "6,24€",
      fullPrice: "24,99€",
      discount: 75,
      until: new Date("2027-01-04T18:00:00Z"),
    });
    // Two at once: the first to end changes the price.
    const both = [...winterSale.active_discounts, { discount_end_date: end - 3600 }];
    expect(sold({ ...winterSale, active_discounts: both })?.until).toEqual(
      new Date("2027-01-04T17:00:00Z"),
    );
    expect(sold({ ...winterSale, active_discounts: [{}] })?.until).toBeNull();
  });

  it("is none at the usual price, for free games, for those to come and for bundles", () => {
    expect(sold(undefined)).toBeNull();
    expect(sold({ formatted_final_price: "24,99€", active_discounts: [] })).toBeNull();
    // A bundle is always cheaper than its games one by one.
    expect(sold({ ...winterSale, active_discounts: undefined })).toBeNull();
    expect(sold({ ...winterSale, discount_pct: 0 })).toBeNull();
    expect(sold({ ...winterSale, formatted_original_price: undefined })).toBeNull();
  });

  it("is none for a month of a subscription, nor for a price Steam doesn't show as a sale", () => {
    const month = { renewal_time_period: 1, formatted_renewal_price: "15,86€" };
    expect(sold({ ...winterSale, recurrence_info: month })).toBeNull();
    expect(sold({ ...winterSale, price_cannot_be_displayed_as_discount: true })).toBeNull();
    expect(sold({ ...winterSale, price_cannot_be_displayed_as_discount: false })).not.toBeNull();
  });

  it("leaves the percentage out where Steam's own page does", () => {
    for (const hidden of ["should_suppress_discount_pct", "hide_discount_pct_for_compliance"])
      expect(sold({ ...winterSale, [hidden]: true })).toMatchObject({
        price: "6,24€",
        discount: null,
      });
  });
});

it("asks for the prices of a country, a hundred games at a time", async () => {
  const requests: { ids: { appid: number }[]; context: { country_code: string } }[] = [];
  const client = new SteamStoreClient({
    intervalMs: 0,
    sleep: async () => {},
    fetch: async (input) => {
      const request = JSON.parse(new URL(String(input)).searchParams.get("input_json") ?? "{}");
      requests.push(request);
      return Response.json({
        response: {
          store_items: request.ids.map(({ appid }: { appid: number }) => ({
            appid,
            success: 1,
            // One in ten is on sale.
            best_purchase_option:
              appid % 10 === 0 ? winterSale : { formatted_final_price: "24,99€" },
          })),
        },
      });
    },
  });
  const ids = Array.from({ length: 150 }, (_, i) => i + 1);
  const sales = await steamSales(ids, "ES", client);
  expect(requests.map((request) => request.ids.length)).toEqual([100, 50]);
  expect(requests.map(({ context }) => context.country_code)).toEqual(["ES", "ES"]);
  expect([...sales.keys()]).toEqual(ids.filter((id) => id % 10 === 0));
  expect(sales.get(10)?.price).toBe("6,24€");
});

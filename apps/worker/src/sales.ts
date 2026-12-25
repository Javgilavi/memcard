// Does Steam still say what's on sale the way we read it? Asks about what its front page has on
// special offer, with the prices of a country. Runs every night (.github/workflows/nightly.yml).
//   pnpm catalogue:sales ES
import { SteamStoreClient, saleOf } from "@memcard/catalogue";

const [country = "ES"] = process.argv.slice(2);
const steam = new SteamStoreClient();
const offers = await steam.getPrices([...new Set(await steam.featured(["specials"]))], country);
let clear = 0;
for (const offer of offers) {
  const sale = saleOf(offer);
  if (sale?.discount && sale.until) clear += 1;
  console.log(`${offer.appid} ${offer.name}: ${JSON.stringify(sale)}`);
}
console.log("As Steam says it:", JSON.stringify(offers[0]?.best_purchase_option));
console.log(`${clear} of ${offers.length} special offers have a price, a discount and an end.`);
// One may have ended a moment ago, or be a bundle or a subscription.
if (offers.length === 0 || clear < offers.length / 2) {
  console.error("Steam answers something else now: see packages/catalogue/src/steam/prices.ts");
  process.exitCode = 1;
}

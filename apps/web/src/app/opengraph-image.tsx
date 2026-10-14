import { t } from "@/lib/i18n";
import { CARD_SIZE, CardLayout, Muted, renderCard, Title } from "@/lib/share-card";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");

/** The card for the home page and any page without its own: the brand and what memcard is. */
export default function Image() {
  return renderCard(() => (
    <CardLayout>
      <Title size={72}>{t("share.homeTitle")}</Title>
      <Muted size={34}>{t("home.heroBody")}</Muted>
    </CardLayout>
  ));
}

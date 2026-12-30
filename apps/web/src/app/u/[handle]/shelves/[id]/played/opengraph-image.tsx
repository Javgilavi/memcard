import { t } from "@/lib/i18n";
import { CARD_SIZE } from "@/lib/share-card";
import { renderShelfCard } from "../card";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");

/** The card shown when someone is dared with a shelf: the shelf's, with the question. */
export default function Image({ params }: { params: Promise<{ handle: string; id: string }> }) {
  return renderShelfCard(params, t("checklists.indexTitle"));
}

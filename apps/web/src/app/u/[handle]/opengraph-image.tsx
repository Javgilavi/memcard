import { t } from "@/lib/i18n";
import {
  CARD_SIZE,
  CardLayout,
  cardNotFound,
  coverForCard,
  FramedCover,
  Muted,
  renderPlayerCard,
  Title,
  truncate,
} from "@/lib/share-card";
import { loadCounts, loadProfile } from "./load";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");

/** The card shown when a profile is shared: name, counts and the four Slots, like a card's contents screen. */
export default async function Image({ params }: { params: Promise<{ handle: string }> }) {
  const profile = await loadProfile((await params).handle);
  if (!profile) return cardNotFound();
  // Positions run 1–4 and may have gaps; each slot keeps its place.
  const slots = [1, 2, 3, 4].map((position) => profile.slots.find((s) => s.position === position));
  const [counts, covers] = await Promise.all([
    loadCounts(profile.id),
    Promise.all(slots.map((slot) => coverForCard(slot?.coverUrl ?? null, 150))),
  ]);
  return renderPlayerCard((text) => (
    <CardLayout>
      <Title>{truncate(text(profile.name) || `@${profile.handle}`, 40)}</Title>
      <Muted>{`@${profile.handle}`}</Muted>
      <Muted>{t("share.profileCounts", { saves: counts.saves, reviews: counts.reviews })}</Muted>
      {/* Always four slots, like a memory card's contents screen; unused ones stay empty. */}
      <div style={{ display: "flex", gap: 22, marginTop: 8 }}>
        {slots.map((slot, i) => (
          <FramedCover
            key={slot?.id ?? `empty-${i}`}
            src={covers[i] ?? null}
            genre={slot?.primaryGenre ?? null}
            width={150}
          />
        ))}
      </div>
    </CardLayout>
  ));
}

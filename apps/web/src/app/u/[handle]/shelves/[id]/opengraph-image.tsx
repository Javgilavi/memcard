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
import { loadList } from "../load";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = t("share.cardAlt");

/** The card shown when a list is shared: its name, its owner and its first covers. */
export default async function Image({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;
  const loaded = await loadList(handle, id);
  if (!loaded) return cardNotFound();
  const { profile, list } = loaded;
  // Only games with art: a blank frame on a shared card looks broken.
  const withArt = list.items.filter((game) => game.coverUrl).slice(0, 5);
  const art = await Promise.all(withArt.map((game) => coverForCard(game.coverUrl, 130)));
  const shown = withArt.flatMap((game, i) => (art[i] ? [{ game, src: art[i] }] : []));
  const count = list.items.length;
  return renderPlayerCard((text) => (
    <CardLayout>
      <Title size={56}>{truncate(text(list.title) || "…", 48)}</Title>
      <Muted>
        {[
          t("lists.by", { name: truncate(text(profile.name) || `@${profile.handle}`, 30) }),
          count === 1 ? t("lists.countOne") : t("lists.count", { count }),
        ].join(" · ")}
      </Muted>
      {shown.length > 0 ? (
        <div style={{ display: "flex", gap: 18, marginTop: 8 }}>
          {shown.map(({ game, src }) => (
            <FramedCover key={game.id} src={src} genre={game.primaryGenre} width={130} />
          ))}
        </div>
      ) : null}
    </CardLayout>
  ));
}

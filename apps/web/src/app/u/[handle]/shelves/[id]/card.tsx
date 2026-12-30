import "server-only";
import { artFirst } from "@/lib/cover-image";
import { t } from "@/lib/i18n";
import {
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

/** The card of a shelf: its name, a line of its own if it has one, its owner and its first covers. */
export async function renderShelfCard(
  params: Promise<{ handle: string; id: string }>,
  line?: string,
) {
  const { handle, id } = await params;
  const loaded = await loadList(handle, id);
  if (!loaded) return cardNotFound();
  const { profile, list } = loaded;
  const withArt = artFirst(list.items).slice(0, 5);
  const art = await Promise.all(withArt.map((game) => coverForCard(game, 130)));
  const shown = withArt.flatMap((game, i) => (art[i] ? [{ game, src: art[i] }] : []));
  const count = list.items.length;
  return renderPlayerCard((text) => (
    <CardLayout>
      <Title size={56}>{truncate(text(list.title) || "…", 48)}</Title>
      <Muted>
        {[
          t("lists.by", { name: truncate(text(profile.name) || `@${profile.handle}`, 30) }),
          count === 1 ? t("lists.countOne") : t("lists.count", { count }),
          line,
        ]
          .filter(Boolean)
          .join(" · ")}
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

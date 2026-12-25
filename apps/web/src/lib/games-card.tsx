import "server-only";
import type { GameSummary } from "@memcard/core";
import {
  CardLayout,
  coverForCard,
  FramedCover,
  Muted,
  renderCard,
  Title,
  truncate,
} from "./share-card";

/** How many covers fit side by side. */
const COVERS = 5;

/** A share picture of a list of games: its name, a line about it and the covers of the first ones. */
export async function renderGamesCard({
  title,
  plainTitle = "",
  line,
  games,
}: {
  title: string;
  /** Instead of a title that our fonts can't write. */
  plainTitle?: string;
  line: string;
  games: GameSummary[];
}) {
  // Only games with art: a blank frame on a shared card looks broken.
  const chosen = games.filter((game) => game.coverUrl).slice(0, COVERS);
  const art = await Promise.all(chosen.map((game) => coverForCard(game.coverUrl, 180)));
  const shown = chosen.flatMap((game, i) => (art[i] ? [{ game, src: art[i] }] : []));
  return renderCard((text) => (
    <CardLayout>
      <Title size={72}>{truncate(text(title) || plainTitle, 48)}</Title>
      <Muted>{line}</Muted>
      {shown.length > 0 ? (
        <div style={{ display: "flex", gap: 20, marginTop: 14 }}>
          {shown.map(({ game, src }) => (
            <FramedCover key={game.id} src={src} genre={game.primaryGenre} width={180} />
          ))}
        </div>
      ) : null}
    </CardLayout>
  ));
}

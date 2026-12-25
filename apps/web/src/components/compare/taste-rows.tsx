import type { TasteComparison } from "@memcard/core";
import { t } from "@/lib/i18n";
import { GameCard } from "../game/game-card";
import { GameRow } from "../game/game-row";
import { RatingBlocks } from "../game/rating-blocks";
import { SuggestedGame } from "../game/suggested-game";
import { Avatar } from "../profile/avatar";

interface Player {
  name: string;
  image: string | null;
}

/** Someone's rating under a game's card. */
function RatingBy({ player, rating }: { player: Player; rating: number }) {
  return (
    <span className="mt-1.5 flex items-center gap-2">
      <Avatar user={player} size={20} named />
      <RatingBlocks rating={rating} size="sm" />
    </span>
  );
}

const item = "w-32 shrink-0 snap-start sm:w-36";

/** The games two players have in common, and what each could play next because of the other. */
export function TasteRows({
  taste,
  player,
  viewer,
}: {
  taste: TasteComparison;
  player: Player;
  viewer: Player;
}) {
  const both = (list: TasteComparison["bothLove"]) =>
    list.map(({ game, yours, theirs }) => (
      <li key={game.id} className={item}>
        <GameCard game={game} />
        <RatingBy player={player} rating={theirs} />
        <RatingBy player={viewer} rating={yours} />
      </li>
    ));
  const { name } = player;
  const list = Date.now();
  return (
    <>
      {taste.bothLove.length > 0 ? (
        <GameRow title={t("compare.bothLove")}>{both(taste.bothLove)}</GameRow>
      ) : null}
      {taste.disagree.length > 0 ? (
        <GameRow title={t("compare.disagree")}>{both(taste.disagree)}</GameRow>
      ) : null}
      {taste.forYou.length > 0 ? (
        <GameRow title={t("compare.forYou", { name })}>
          {taste.forYou.map(({ game, rating }) => (
            <li key={game.id} className={item}>
              <SuggestedGame gameId={game.id} title={game.title} list={list}>
                <GameCard game={game} />
                <RatingBy player={player} rating={rating} />
              </SuggestedGame>
            </li>
          ))}
        </GameRow>
      ) : null}
      {taste.forThem.length > 0 ? (
        <GameRow title={t("compare.forThem", { name })}>
          {taste.forThem.map(({ game, rating }) => (
            <li key={game.id} className={item}>
              <GameCard game={game} />
              <RatingBy player={viewer} rating={rating} />
            </li>
          ))}
        </GameRow>
      ) : null}
    </>
  );
}

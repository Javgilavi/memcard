import type { GameTogether, PersonBrief } from "@memcard/core";
import { LOVED } from "@memcard/core";
import { t } from "@/lib/i18n";
import { GameCard } from "../game/game-card";
import { RecommendButton } from "../people/recommend-button";

/** The most telling thing about a game for the group: who's missing it, or who's playing it. */
function tell({ players, missing }: GameTogether, viewerId: string, people: PersonBrief[]) {
  const nameOf = (id: string) => people.find((person) => person.id === id)?.name ?? "";
  if (missing) {
    const key = players.has(missing) ? "wishlist" : "missing";
    return missing === viewerId
      ? t(`together.${key}You`)
      : t(`together.${key}`, { name: nameOf(missing) });
  }
  const say = (key: "playing" | "queued" | "loved" | "dropped", ids: string[]) => {
    const [first] = ids;
    if (!first) return null;
    if (ids.length === 1)
      return first === viewerId
        ? t(`together.${key}You`)
        : t(`together.${key}`, { name: nameOf(first) });
    const who =
      ids.length <= people.length
        ? t("together.some", { count: ids.length })
        : t(people.length === 1 ? "together.both" : "together.everyone");
    return t(`together.${key}Many`, { who });
  };
  const on = (status: string) =>
    [...players].filter(([, player]) => player.status === status).map(([id]) => id);
  const lovers = [...players].filter(([, { rating }]) => (rating ?? 0) >= LOVED).map(([id]) => id);
  return (
    say("playing", on("playing")) ??
    say("queued", on("queued")) ??
    say("loved", lovers) ??
    say("dropped", on("dropped"))
  );
}

/** A game the group could play: how, and who has what to say about it. */
export function GameTogetherCard({
  row,
  viewerId,
  people,
  followers,
  eager,
}: {
  row: GameTogether;
  viewerId: string;
  /** Playing with the viewer. */
  people: PersonBrief[];
  /** The ones who follow the viewer, by id: a game they're missing can be recommended to them. */
  followers?: Set<string>;
  eager?: boolean;
}) {
  const line = tell(row, viewerId, people);
  const missing =
    row.missing && followers?.has(row.missing)
      ? people.find((person) => person.id === row.missing)
      : undefined;
  return (
    <li>
      <GameCard game={row.game} size="fill" eager={eager} />
      <p className="mt-2 text-xs text-ink-muted">
        {row.ways.map((way) => t(`together.way.${way}`)).join(" · ")}
      </p>
      {line ? <p className="mt-0.5 text-sm leading-tight font-semibold">{line}</p> : null}
      {missing ? (
        <RecommendButton
          game={{ id: row.game.id, title: row.game.title }}
          to={missing.id}
          label={t("recommend.tell", { name: missing.name })}
          className="mt-2 max-w-full"
        />
      ) : null}
    </li>
  );
}

import type { GameWithFriends, PersonBrief } from "@memcard/core";
import { CardScroller } from "@/components/ui/card-scroller";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";
import { GameCard } from "../game/game-card";
import { LiveDot } from "../playing/live-dot";
import { Avatar } from "../profile/avatar";

/** "Ana", "Ana and Luis", "Ana and 2 others". */
function namesOf(friends: PersonBrief[]) {
  const [first, second] = friends;
  if (!first) return "";
  if (!second) return first.name;
  if (friends.length === 2) return t("people.playingTwo", { a: first.name, b: second.name });
  return t("people.playingMany", { a: first.name, count: friends.length - 1 });
}

/** Whose faces go under a game's card, and their names. */
export function FriendsUnderCard({ friends }: { friends: PersonBrief[] }) {
  return (
    <div className="mt-2 flex items-center gap-1.5">
      <span className="flex shrink-0 -space-x-1.5">
        {friends.slice(0, 3).map((friend) => (
          <Link
            key={friend.id}
            href={`/u/${friend.handle}`}
            aria-label={t("people.profileOf", { name: friend.name })}
            className="inline-flex rounded-[3px] ring-2 ring-paper"
          >
            <Avatar user={friend} size={24} />
          </Link>
        ))}
      </span>
      <span className="min-w-0 truncate text-xs text-ink-muted">{namesOf(friends)}</span>
    </div>
  );
}

/**
 * Games the people you follow are playing these days, each card with who is
 * playing it underneath; first, with a light, those that somebody is at right
 * now. Scrolls sideways like the other rows.
 */
export function FriendsPlaying({ rows }: { rows: GameWithFriends[] }) {
  return (
    <CardScroller>
      {rows.map(({ game, friends }) => (
        <li key={game.id} className="w-32 shrink-0 sm:w-36">
          <GameCard game={game} />
          <FriendsUnderCard friends={friends} />
          {friends.some(({ live }) => live) ? (
            <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold">
              <LiveDot /> {t("playing.friend")}
            </p>
          ) : null}
        </li>
      ))}
    </CardScroller>
  );
}

import { type FriendOnGame, formatAverage } from "@memcard/core";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";
import { RatingBlocks } from "../game/rating-blocks";
import { Avatar } from "../profile/avatar";
import { Mono, SectionTitle } from "../ui/primitives";

/** On a game page: what the people you follow made of it, with a link to what they wrote. */
export function FriendsOnGame({ friends }: { friends: FriendOnGame[] }) {
  if (friends.length === 0) return null;
  const ratings = friends.flatMap((f) => (f.rating === null ? [] : [f.rating]));
  // One rating is no average: it already shows next to the name.
  const average =
    ratings.length > 1 ? formatAverage(ratings.reduce((a, b) => a + b, 0) / ratings.length) : null;
  return (
    <section>
      <SectionTitle
        action={average ? <Mono>{t("game.friendsAverage", { avg: average })}</Mono> : null}
      >
        {t("game.friends")}
      </SectionTitle>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {friends.map((friend) => (
          <li
            key={friend.id}
            className="flex items-center gap-3 border border-line bg-surface/80 px-3 py-2"
          >
            <span aria-hidden="true" className="shrink-0">
              <Avatar user={friend} size={36} />
            </span>
            <div className="min-w-0 flex-1">
              <Link
                href={`/u/${encodeURIComponent(friend.handle)}`}
                className="block truncate font-semibold hover:text-signal-text"
              >
                {friend.name}
              </Link>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                {friend.rating ? <RatingBlocks rating={friend.rating} size="sm" /> : null}
                {friend.status ? <Mono>{t(`status.${friend.status}`)}</Mono> : null}
              </div>
            </div>
            {friend.reviewSaveId ? (
              <Link
                href={`/saves/${friend.reviewSaveId}`}
                aria-label={t("game.friendsReviewOf", { name: friend.name })}
                className="shrink-0 text-sm font-semibold text-signal-text hover:underline"
              >
                {t("game.friendsReview")}
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

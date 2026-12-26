import type { listDailyFriends } from "@memcard/core";
import { Avatar } from "@/components/profile/avatar";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";

type Friend = Awaited<ReturnType<typeof listDailyFriends>>[number];

function status(friend: Friend) {
  if (friend.solved) return t("daily.friendSolved", { tries: friend.tries });
  if (friend.finished) return t("daily.friendFailed");
  return t("daily.friendPlaying", { tries: friend.tries });
}

/** A friend's grid: coloured squares per try, never letters. Decorative; the status says it. */
function MiniGrid({ pattern }: { pattern: NonNullable<Friend["pattern"]> }) {
  return (
    <span className="daily-mini-grid" aria-hidden="true">
      {pattern.map((row, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: one row per try, in order
        <span key={i} className="daily-mini-row">
          {(typeof row === "string" ? [row] : row).map((mark, j) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed letter positions
            <span key={j} className={`daily-mini-cell is-${mark}`} />
          ))}
        </span>
      ))}
    </span>
  );
}

/** How the people you follow did on a puzzle; their grids show once you've finished it. */
export function DailyFriends({
  friends,
  finished,
  past = false,
}: {
  friends: Friend[];
  finished: boolean;
  past?: boolean;
}) {
  return (
    <section
      className="rounded-xl border border-line bg-surface p-5"
      aria-labelledby="daily-friends"
    >
      <h2 id="daily-friends" className="mb-1 text-xl font-bold">
        {past ? t("daily.past.friends") : t("daily.friendsToday")}
      </h2>
      {friends.length === 0 ? (
        <p className="text-sm text-ink-muted">
          {t("daily.friendsEmpty")}{" "}
          <Link href="/people" className="font-semibold text-signal-text hover:underline">
            {t("daily.findFriends")}
          </Link>
        </p>
      ) : (
        <>
          <p className="mb-4 text-xs text-ink-muted">
            {finished ? t("daily.friendsGrids") : t("daily.friendsHidden")}
          </p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {friends.map((friend) => (
              <li key={friend.id} className="flex items-center gap-3">
                <Avatar user={friend} size={36} />
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/u/${encodeURIComponent(friend.handle)}`}
                    className="block truncate font-semibold hover:text-signal-text"
                  >
                    {friend.name}
                  </Link>
                  <p className="text-xs text-ink-muted">
                    {status(friend)}
                    {friend.points > 0 ? ` · ${friend.points} ${t("daily.pointsShort")}` : ""}
                  </p>
                </div>
                {friend.pattern ? <MiniGrid pattern={friend.pattern} /> : null}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

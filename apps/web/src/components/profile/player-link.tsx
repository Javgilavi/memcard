import Link from "@/components/ui/link";
import { Avatar } from "./avatar";

/** A player's picture and name, which lead to their profile. A long name breaks over lines. */
export function PlayerLink({
  player,
  size = 22,
  className = "text-ink hover:text-signal-text",
}: {
  player: { handle: string; name: string; image: string | null };
  size?: number;
  className?: string;
}) {
  return (
    <Link
      href={`/u/${player.handle}`}
      className={`inline-flex min-h-6 max-w-full min-w-0 items-center gap-2 font-semibold ${className}`}
    >
      <Avatar user={player} size={size} />
      <span className="min-w-0">{player.name}</span>
    </Link>
  );
}

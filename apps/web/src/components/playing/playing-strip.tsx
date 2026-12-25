import { viewerTimer } from "@/lib/play-timer";
import { StripLink } from "./strip-link";

/** What the player is playing right now, under the header of every page, until they stop the clock. */
export async function PlayingStrip() {
  const timer = await viewerTimer();
  if (!timer) return null;
  return (
    <StripLink
      title={timer.game.title}
      since={timer.startedAt.getTime()}
      now={Date.now()}
      forgotten={timer.forgotten}
    />
  );
}

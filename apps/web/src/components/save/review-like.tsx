import type { ReviewLikes } from "@memcard/core";
import { setReviewLikedAction } from "@/app/saves/[id]/actions";
import { LikeButton } from "./like-button";

/** The like control for one review, set up for whoever is looking at it. */
export function ReviewLike({
  saveId,
  authorHandle,
  likes,
  viewer,
}: {
  saveId: string;
  authorHandle: string;
  likes: ReviewLikes | undefined;
  viewer: { handle: string } | null;
}) {
  const own = viewer?.handle === authorHandle;
  return (
    <LikeButton
      count={likes?.count ?? 0}
      liked={likes?.liked ?? false}
      signedIn={Boolean(viewer)}
      toggle={viewer && !own ? setReviewLikedAction.bind(null, saveId) : undefined}
    />
  );
}

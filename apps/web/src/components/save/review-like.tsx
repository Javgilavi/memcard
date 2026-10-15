import type { ReviewLikes } from "@memcard/core";
import { setReviewLikedAction } from "@/app/saves/[id]/actions";
import { LikeButton } from "./like-button";

/** The like control for one review, set up for whoever is looking at it. */
export function ReviewLike({
  saveId,
  author,
  likes,
  viewer,
}: {
  saveId: string;
  author: { id: string; name: string };
  likes: ReviewLikes | undefined;
  viewer: { id: string } | null;
}) {
  const own = viewer?.id === author.id;
  return (
    <LikeButton
      authorName={author.name}
      count={likes?.count ?? 0}
      liked={likes?.liked ?? false}
      signedIn={Boolean(viewer)}
      toggle={viewer && !own ? setReviewLikedAction.bind(null, saveId) : undefined}
    />
  );
}

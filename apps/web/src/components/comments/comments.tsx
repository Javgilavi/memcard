import type { Comment } from "@memcard/core";
import { ActionForm } from "@/components/ui/action-form";
import Link from "@/components/ui/link";
import { formatRelative } from "@/lib/format";
import { t } from "@/lib/i18n";
import { Avatar } from "../profile/avatar";
import { Spoiler } from "../save/spoiler";
import { ConfirmButton } from "../ui/confirm-button";
import { buttonClass, SectionTitle } from "../ui/primitives";
import { ReportForm } from "../ui/report-form";
import { SignInLink } from "../ui/sign-in-link";
import {
  addCommentAction,
  type CommentPlace,
  deleteCommentAction,
  editCommentAction,
  reportCommentAction,
} from "./actions";
import { CommentForm } from "./comment-form";

/** Edited, if changed more than a minute after it was written. */
const edited = (comment: Comment) =>
  comment.updatedAt.getTime() - comment.createdAt.getTime() > 60_000;

/** The conversation under a review or a shelf: comments, and a form for signed-in players. */
export function Comments({
  place,
  comments,
  total,
  viewer,
  ownerId,
  moderator,
  blocked = false,
}: {
  place: CommentPlace;
  comments: Comment[];
  /** All visible comments; more than shown on a very long thread. */
  total: number;
  viewer: { id: string } | null;
  /** Whose review or shelf it is: they can remove any comment under it. */
  ownerId: string;
  moderator: boolean;
  /** The viewer and the owner blocked each other: no commenting. */
  blocked?: boolean;
}) {
  const onShelf = "listId" in place;
  const about = onShelf ? place.listId : place.saveId;
  return (
    <section id="comments" aria-labelledby="comments-title" className="max-w-3xl">
      <SectionTitle>
        <span id="comments-title">{t("comments.title", { count: total })}</span>
      </SectionTitle>
      {total > comments.length ? (
        <p className="mb-4 text-sm text-ink-muted">
          {t("comments.latestOnly", { count: comments.length })}
        </p>
      ) : null}
      {comments.length === 0 ? (
        <p className="mb-4 text-ink-muted">{t("comments.empty")}</p>
      ) : (
        <ol className="mb-6 space-y-5">
          {comments.map((comment) => {
            const mine = viewer?.id === comment.author.id;
            const canDelete = mine || viewer?.id === ownerId || moderator;
            return (
              <li key={comment.id} className="flex gap-3">
                <Avatar user={comment.author} size={32} />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                    <Link
                      href={`/u/${encodeURIComponent(comment.author.handle)}`}
                      className="min-w-0 font-semibold hover:text-signal-text"
                    >
                      {comment.author.name}
                    </Link>
                    {comment.author.id === ownerId ? (
                      <span className="font-mono text-[11px] text-ink-muted">
                        {onShelf ? t("comments.ownerBadge") : t("comments.authorBadge")}
                      </span>
                    ) : null}
                    <time
                      dateTime={comment.createdAt.toISOString()}
                      className="font-mono text-xs text-ink-muted"
                    >
                      {formatRelative(comment.createdAt)}
                    </time>
                    {edited(comment) ? (
                      <span className="font-mono text-xs text-ink-muted">
                        {t("comments.edited")}
                      </span>
                    ) : null}
                  </p>
                  <div className="break-words whitespace-pre-line">
                    <Spoiler
                      hidden={comment.hasSpoilers && !mine}
                      notice={t("comments.spoilerHidden")}
                      reveal={t("comments.showSpoiler")}
                    >
                      {comment.body}
                    </Spoiler>
                  </div>
                  {viewer ? (
                    <div className="flex flex-wrap items-start gap-x-4 gap-y-2 text-sm">
                      {mine ? (
                        <details className="open:w-full">
                          <summary className="inline-flex min-h-6 cursor-pointer items-center text-ink-muted hover:text-ink">
                            {t("comments.edit")}
                          </summary>
                          <div className="mt-2">
                            <CommentForm
                              action={editCommentAction.bind(null, comment.id, place)}
                              draftName={`comment:${comment.id}`}
                              id={`edit-${comment.id}`}
                              initial={{ body: comment.body, hasSpoilers: comment.hasSpoilers }}
                              submitLabel={t("comments.saveEdit")}
                              label={t("comments.editLabel")}
                            />
                          </div>
                        </details>
                      ) : (
                        <details>
                          <summary className="inline-flex min-h-6 cursor-pointer items-center text-ink-muted hover:text-ink">
                            {t("comments.report")}
                          </summary>
                          <div className="mt-2">
                            <ReportForm
                              action={reportCommentAction.bind(null, comment.id, place)}
                              id={`report-${comment.id}`}
                            />
                          </div>
                        </details>
                      )}
                      {canDelete ? (
                        <ActionForm action={deleteCommentAction.bind(null, comment.id, place)}>
                          <ConfirmButton
                            message={t("comments.deleteConfirm")}
                            className="inline-flex min-h-6 items-center text-ink-muted underline hover:text-signal-text"
                          >
                            {t("comments.delete")}
                          </ConfirmButton>
                        </ActionForm>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {viewer && blocked ? (
        <p className="text-ink-muted">
          {onShelf ? t("safety.cantCommentOnShelf") : t("safety.cantInteract")}
        </p>
      ) : viewer ? (
        <CommentForm
          action={addCommentAction.bind(null, place)}
          draftName={`comment:${about}`}
          id="new-comment"
          submitLabel={t("comments.send")}
        />
      ) : (
        <SignInLink className={buttonClass("secondary")}>{t("comments.signIn")}</SignInLink>
      )}
    </section>
  );
}

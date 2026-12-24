"use client";

import { type ReactNode, useOptimistic, useState, useTransition } from "react";
import { hideSuggestionAction, queueSuggestionAction } from "@/app/for-you/actions";
import { t } from "@/lib/i18n";
import { useToast } from "../ui/toast";

type Answer = "queued" | "hidden" | null;

/** Answers given since the site was opened: the browser's Back button brings the same list back. */
const given = new Map<string, Answer>();

const button =
  "flex min-h-9 items-center justify-center gap-1 border text-sm font-semibold transition motion-safe:active:scale-95";
const plain = "border-line bg-surface hover:border-signal hover:text-signal-text";

/**
 * A suggested game's card (`children`) with what to do about it underneath: queue it, or "not for
 * me". The card stays where it is afterwards, with an undo, so the list doesn't move under the
 * finger; the next list comes without it.
 */
export function SuggestedGame({
  gameId,
  title,
  list,
  children,
}: {
  gameId: string;
  title: string;
  /** Which list this is: answers belong to the one they were given to. */
  list: number;
  children: ReactNode;
}) {
  const toast = useToast();
  const key = `${list}:${gameId}`;
  const [saved, setSaved] = useState<Answer>(() => given.get(key) ?? null);
  const [answer, setAnswer] = useOptimistic(saved);
  const [, startTransition] = useTransition();
  const queued = answer === "queued";
  const hidden = answer === "hidden";

  const choose = (next: Answer) =>
    startTransition(async () => {
      setAnswer(next);
      const result = await (queued || next === "queued"
        ? queueSuggestionAction(gameId, next === "queued")
        : hideSuggestionAction(gameId, next === "hidden"));
      if (!result?.ok) return toast(result?.message ?? t("errors.generic"), "error");
      given.set(key, next);
      setSaved(next);
      if (next === "queued") toast(t("status.toast.queued"));
      if (next === "hidden") toast(t("forYou.hiddenToast", { title }));
    });

  return (
    <>
      <div className={hidden ? "grayscale" : undefined}>{children}</div>
      <div className="mt-2 flex items-center gap-1">
        {hidden ? (
          <span className="flex-1 text-center text-sm text-ink-muted">{t("forYou.hidden")}</span>
        ) : (
          <button
            type="button"
            aria-pressed={queued}
            aria-label={`${queued ? t("forYou.queued") : t("forYou.queue")}: ${title}`}
            onClick={() => choose(queued ? null : "queued")}
            className={`${button} flex-1 ${queued ? "border-transparent bg-ink text-paper" : plain}`}
          >
            <span aria-hidden="true">{queued ? "✓" : "+"}</span>
            {queued ? t("forYou.queued") : t("forYou.queue")}
          </button>
        )}
        {queued ? null : (
          // One button for both, so that whoever pressed it with the keyboard stays on it.
          <button
            type="button"
            aria-label={`${hidden ? t("forYou.undo") : t("forYou.notForMe")}: ${title}`}
            title={hidden ? undefined : t("forYou.notForMe")}
            onClick={() => choose(hidden ? null : "hidden")}
            className={`${button} ${plain} ${hidden ? "flex-1" : "w-9 shrink-0"}`}
          >
            {hidden ? t("forYou.undo") : <span aria-hidden="true">×</span>}
          </button>
        )}
      </div>
    </>
  );
}

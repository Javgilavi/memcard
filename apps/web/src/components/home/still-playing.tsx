"use client";

import type { StillPlayingAnswer } from "@memcard/core";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { answerStillPlayingAction } from "@/app/home/actions";
import { rateGameAction } from "@/app/rate/actions";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { RatingSlider } from "../game/rating-input";
import Link from "../ui/link";
import { buttonClass } from "../ui/primitives";
import { useToast } from "../ui/toast";
import { useSend } from "../ui/use-send";
import { Strip, StripText } from "./strip";

/** A game being played that has stood still for weeks. */
export interface StandingGame {
  id: string;
  title: string;
  lastPlayedOn: string | null;
  cover: ReactNode;
}

const ANSWERS = [
  "playing",
  "finished",
  "paused",
  "dropped",
] as const satisfies StillPlayingAnswer[];

/**
 * Asks what became of a game that stands still, below the ones being played: a tap answers, and the
 * next one takes its place. A finished one stays to be rated, while it's fresh in mind. It's on the
 * page also with nothing to ask, so that the last answer has somewhere to leave the focus.
 */
export function StillPlaying({ game, month }: { game: StandingGame | null; month: string }) {
  const [finished, setFinished] = useState<
    (StandingGame & { finishedOn: string; saveId: string }) | null
  >(null);
  const [draft, setDraft] = useState(0);
  const [pending, send] = useSend();
  const toast = useToast();
  const place = useRef<HTMLDivElement>(null);
  const answered = useRef(false);
  const shown = finished ?? game;

  // The button that had the focus says something else now, or is gone.
  // biome-ignore lint/correctness/useExhaustiveDependencies: on every change of what's asked
  useEffect(() => {
    if (answered.current) place.current?.focus({ preventScroll: true });
  }, [shown?.id, finished === null]);

  function answer(said: StillPlayingAnswer) {
    if (!game || pending) return;
    send(async () => {
      const state = await answerStillPlayingAction(game.id, said);
      if (!state?.ok) return state;
      answered.current = true;
      if ("save" in state && state.save && state.finishedOn && !state.save.rating) {
        setDraft(0);
        setFinished({ ...game, finishedOn: state.finishedOn, saveId: state.save.id });
      } else toast(t(`stillPlaying.said.${said}`, { title: game.title }));
    });
  }

  function rate(rating: number) {
    if (!finished) return;
    const { id, title } = finished;
    setFinished(null);
    send(async () => {
      const state = await rateGameAction(id, rating);
      if (state?.ok) toast(t("stillPlaying.rated", { title }));
      return state;
    });
  }

  return (
    <div ref={place} tabIndex={-1} className="outline-none">
      {finished ? (
        <Strip label={t("stillPlaying.rateTitle", { title: finished.title })} tall className="mt-4">
          <div className="flex items-start gap-3">
            {finished.cover}
            <StripText
              title={t("stillPlaying.rateTitle", { title: finished.title })}
              body={t("stillPlaying.finishedOn", { date: formatDate(finished.finishedOn) })}
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-3">
            <RatingSlider
              value={draft}
              onChange={setDraft}
              onPick={rate}
              onEnter={() => draft > 0 && rate(draft)}
              label={t("stillPlaying.rating", { title: finished.title })}
            />
            <div className="flex flex-wrap gap-2">
              {draft > 0 ? (
                <button
                  type="button"
                  onClick={() => rate(draft)}
                  className={buttonClass("primary", "px-3 py-1.5")}
                >
                  {t("rate.save")}
                </button>
              ) : null}
              <Link
                href={`/saves/${finished.saveId}/edit`}
                className={buttonClass("secondary", "px-3 py-1.5")}
              >
                {t("stillPlaying.review")}
              </Link>
              <button
                type="button"
                onClick={() => setFinished(null)}
                className={buttonClass("ghost", "px-3 py-1.5")}
              >
                {t("rate.skip")}
              </button>
            </div>
          </div>
        </Strip>
      ) : game ? (
        <Strip
          label={t("stillPlaying.title", { title: game.title })}
          closing={{ strip: "still", value: month, label: t("stillPlaying.close") }}
          tall
          className="mt-4"
        >
          <div className="flex items-start gap-3 pr-8">
            {game.cover}
            <StripText
              title={t("stillPlaying.title", { title: game.title })}
              body={
                game.lastPlayedOn
                  ? t("stillPlaying.last", { date: formatDate(game.lastPlayedOn) })
                  : t("stillPlaying.unknown")
              }
            />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:flex">
            {ANSWERS.map((said) => (
              <button
                key={said}
                type="button"
                // Not `disabled`: that would take the focus away while the answer is on its way.
                aria-disabled={pending}
                onClick={() => answer(said)}
                className={buttonClass("secondary", "px-3 py-1.5 aria-disabled:opacity-60")}
              >
                {said === "playing" ? t("stillPlaying.yes") : t(`status.${said}`)}
              </button>
            ))}
          </div>
        </Strip>
      ) : null}
    </div>
  );
}

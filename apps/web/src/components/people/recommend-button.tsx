"use client";

import type { Listener, RecommendationReason } from "@memcard/core";
import { useId, useRef, useState } from "react";
import { loadRecommendAction, recommendAction } from "@/app/games/[slug]/actions";
import { t } from "@/lib/i18n";
import { Avatar } from "../profile/avatar";
import Link from "../ui/link";
import { buttonClass, FieldError } from "../ui/primitives";
import { useToast } from "../ui/toast";
import { useSend } from "../ui/use-send";

/** In the order they're offered. */
const REASONS = [
  "love",
  "together",
  "story",
  "short",
  "relaxing",
  "talk",
] as const satisfies RecommendationReason[];

/** What to know before recommending the game to someone, or why it can't be. */
function noteOn(person: Listener) {
  if (person.told) return t("recommend.told");
  if (person.full) return t("recommend.full");
  if (person.status === "playing") return t("recommend.playing");
  if (person.played) return t("recommend.played");
  if (person.status === "queued") return t("recommend.queued");
  return person.status === "wishlist" ? t("recommend.wishlist") : null;
}

/**
 * Recommends a game to people who follow the player: a sheet on phones and a dialog on bigger
 * screens, with why and who to. The people are asked for when it opens.
 */
export function RecommendButton({
  game,
  to,
  label = t("recommend.button"),
  className = "",
}: {
  game: { id: string; title: string };
  /** The id of someone to have chosen from the start, to play it with. */
  to?: string;
  label?: string;
  className?: string;
}) {
  const toast = useToast();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [people, setPeople] = useState<Listener[] | null>(null);
  /** The game can be played with others, so playing it together is a reason. */
  const [withOthers, setWithOthers] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [reason, setReason] = useState<RecommendationReason>(to ? "together" : "love");
  const [error, setError] = useState<string>();
  // Said inside the dialog: a toast would be behind it.
  const [pending, send] = useSend(setError);
  const close = () => dialog.current?.close();

  const open = () => {
    dialog.current?.showModal();
    setPeople(null);
    setError(undefined);
    send(async () => {
      const found = await loadRecommendAction(game.id);
      setPeople(found.people);
      setWithOthers(found.withOthers);
      setChosen(
        found.people
          .filter((person) => person.id === to && !person.told && !person.full)
          .map((person) => person.id),
      );
    });
  };

  const recommend = () =>
    send(async () => {
      const result = await recommendAction(game.id, chosen, reason);
      if (!result.ok) return result;
      close();
      const names = people?.filter((person) => result.sent.includes(person.id)) ?? [];
      toast(
        names.length === 1 && names[0]
          ? t("recommend.sentOne", { name: names[0].name })
          : t("recommend.sent", { count: names.length }),
      );
    });

  return (
    <>
      <button
        type="button"
        onClick={open}
        className={buttonClass("secondary", `px-3 py-1.5 ${className}`)}
      >
        <svg viewBox="0 0 16 16" className="size-4 shrink-0" aria-hidden="true" fill="currentColor">
          <path d="M2 2h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H8l-4 3v-3H2a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Zm6 8 2.6-2.5a1.6 1.6 0 0 0-2.3-2.3L8 5.5l-.3-.3a1.6 1.6 0 0 0-2.3 2.3L8 10Z" />
        </svg>
        <span className="min-w-0 truncate">{label}</span>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-md bg-surface p-5 text-ink sm:m-auto sm:max-w-lg sm:rounded-md"
      >
        <h2 id={`${id}-title`} className="text-2xl font-bold break-words">
          {t("recommend.title", { title: game.title })}
        </h2>
        {people === null && error ? (
          <div className="py-8 text-center">
            <FieldError message={error} />
          </div>
        ) : people === null ? (
          <p role="status" className="py-8 text-center text-ink-muted">
            {t("recommend.loading")}
          </p>
        ) : people.length === 0 ? (
          <div className="mt-3 space-y-4">
            <p className="text-ink-muted">{t("recommend.nobody")}</p>
            <Link href="/people" className={buttonClass("primary")}>
              {t("people.homeLink")}
            </Link>
          </div>
        ) : (
          <div className="mt-4 space-y-5">
            <fieldset className="min-w-0">
              <legend className="text-sm font-semibold">{t("recommend.why")}</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {REASONS.filter((name) => withOthers || name !== "together").map((name) => (
                  <label
                    key={name}
                    className={`relative cursor-pointer rounded-2xl border px-3 py-1.5 text-sm font-semibold transition ${reason === name ? "border-ink bg-ink text-paper" : "border-line hover:border-ink-muted"}`}
                  >
                    <input
                      type="radio"
                      name={`${id}-reason`}
                      checked={reason === name}
                      onChange={() => setReason(name)}
                      className="sr-only"
                    />
                    {t(`recommend.reason.${name}`)}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="min-w-0">
              <legend className="text-sm font-semibold">{t("recommend.who")}</legend>
              <ul className="mt-2 max-h-64 divide-y divide-line overflow-y-auto border border-line">
                {people.map((person) => {
                  const note = noteOn(person);
                  const unavailable = person.told || person.full;
                  return (
                    <li key={person.id}>
                      <label
                        className={`flex items-center gap-3 px-3 py-2 ${unavailable ? "" : "cursor-pointer hover:bg-paper"}`}
                      >
                        <input
                          type="checkbox"
                          checked={chosen.includes(person.id)}
                          disabled={unavailable}
                          onChange={(event) =>
                            setChosen(
                              event.target.checked
                                ? [...chosen, person.id]
                                : chosen.filter((other) => other !== person.id),
                            )
                          }
                          className="size-5 shrink-0 accent-signal"
                        />
                        <Avatar
                          user={person}
                          size={32}
                          className={unavailable ? "grayscale" : undefined}
                        />
                        <span className="min-w-0 flex-1">
                          <span
                            className={`block truncate font-semibold ${unavailable ? "text-ink-muted" : ""}`}
                          >
                            {person.name}
                          </span>
                          {note ? (
                            <span className="block text-xs text-ink-muted">{note}</span>
                          ) : null}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
            <FieldError message={error} />
          </div>
        )}
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={close} className={buttonClass("ghost")}>
            {t("save.cancel")}
          </button>
          {people && people.length > 0 ? (
            <button
              type="button"
              onClick={recommend}
              disabled={pending || chosen.length === 0}
              className={buttonClass("primary")}
            >
              {t("recommend.send")}
            </button>
          ) : null}
        </div>
      </dialog>
    </>
  );
}

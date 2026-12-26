"use client";

import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from "react";
import {
  dropTimerAction,
  type SaveTimerState,
  saveTimerAction,
  shareTimerAction,
} from "@/app/playing/actions";
import Link from "@/components/ui/link";
import type { FormState } from "@/lib/actions";
import { PLAYING_NOTE } from "@/lib/drafts";
import { formatMinutes } from "@/lib/format";
import { t } from "@/lib/i18n";
import { type CardGame, GameCard } from "../game/game-card";
import { SaveBurst } from "../save/quick-log";
import { buttonClass, FieldError, Input, Label, Textarea } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";
import { useToast } from "../ui/toast";
import { useForm } from "../ui/use-form";
import { useSend } from "../ui/use-send";
import { Clock } from "./clock";
import { LiveDot } from "./live-dot";

export interface RunningTimer {
  game: CardGame;
  since: number;
  /** It has run for so long that they probably forgot to stop it. */
  forgotten: boolean;
  shared: boolean;
}

/**
 * The note they're writing, kept in this browser until they stop: phones forget the page while
 * somebody plays for two hours.
 */
const draft = {
  read(since: number) {
    try {
      const kept = JSON.parse(localStorage.getItem(PLAYING_NOTE) ?? "null");
      if (kept?.since === since && typeof kept.note === "string") return kept.note;
      // Of a clock that isn't running any more.
      localStorage.removeItem(PLAYING_NOTE);
    } catch {
      // Storage can be blocked: there's nothing to go on from.
    }
    return "";
  },
  keep(since: number, note: string) {
    try {
      if (note) localStorage.setItem(PLAYING_NOTE, JSON.stringify({ since, note }));
      else localStorage.removeItem(PLAYING_NOTE);
    } catch {
      // Storage can be blocked or full: the note is still in the page.
    }
  },
};

/** The clock, then how long it was, then what was saved. `children` is what shows without a clock. */
export function PlayingNow({
  timer,
  now,
  children,
}: {
  timer: RunningTimer | null;
  now: number;
  children: ReactNode;
}) {
  const { form, state } = useForm(saveTimerAction);
  // Once it's saved there's no clock any more: this says what it was.
  const [last, setLast] = useState(timer);
  if (timer && timer.since !== last?.since) setLast(timer);
  // What went wrong with an earlier clock says nothing about this one. An answer that never came
  // is about the one on the page.
  const about = state && "since" in state ? state.since : last?.since;
  const said = about === last?.since ? state : null;
  if (timer) return <Running key={timer.since} timer={timer} now={now} state={said} form={form} />;
  if (last && said?.ok && said.saved) return <Saved {...last} saved={said.saved} />;
  return children;
}

function Running({
  timer: { game, since, forgotten, shared },
  now,
  state,
  form,
}: {
  timer: RunningTimer;
  now: number;
  state: FormState;
  form: ComponentProps<"form">;
}) {
  const [stopped, setStopped] = useState(forgotten);
  const [length, setLength] = useState({ hours: "", minutes: "" });
  const [note, setNote] = useState("");
  const [seen, setSeen] = useState(shared);
  const [timeZone, setTimeZone] = useState("");
  const [busy, send] = useSend();
  const question = useRef<HTMLParagraphElement>(null);
  const toast = useToast();

  useEffect(() => {
    setNote(draft.read(since));
    setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  }, [since]);

  function stop() {
    if (!forgotten) {
      const played = Math.max(1, Math.round((Date.now() - since) / 60_000));
      setLength({ hours: String(Math.floor(played / 60)), minutes: String(played % 60) });
    }
    setStopped(true);
    // Their button is gone: whoever reads with a screen reader or moves with Tab goes on from here.
    requestAnimationFrame(() => question.current?.focus());
  }

  return (
    <div className="mx-auto max-w-md">
      <div className="flex flex-col items-center text-center">
        <GameCard game={game} size="pile" showStore={false} eager />
        <p className="mt-5 flex items-center gap-2 font-mono text-xs tracking-widest text-ink-muted uppercase">
          <LiveDot /> {t("playing.title")}
        </p>
        <h1 className="mt-1 font-game text-3xl font-semibold break-words sm:text-4xl">
          <Link href={`/games/${game.slug}`} className="hover:text-signal-text">
            {game.title}
          </Link>
        </h1>
      </div>

      <form {...form} className="mt-4 space-y-5">
        <input type="hidden" name="since" value={since} />
        <input type="hidden" name="timeZone" value={timeZone} />
        {stopped ? (
          <fieldset
            aria-labelledby="playing-question"
            className="notch border border-line bg-surface p-4 sm:p-5"
          >
            <p id="playing-question" ref={question} tabIndex={-1} className="text-lg font-bold">
              {t(forgotten ? "playing.forgottenTitle" : "playing.howLong")}
            </p>
            {forgotten ? (
              <p className="mt-1 text-sm text-ink-muted">
                {t("playing.forgottenBody", { hours: Math.floor((now - since) / 3_600_000) })}
              </p>
            ) : null}
            <div className="mt-3 grid grid-cols-2 gap-3">
              {(["hours", "minutes"] as const).map((unit) => (
                <div key={unit}>
                  <Label htmlFor={`playing-${unit}`}>{t(`playing.${unit}`)}</Label>
                  <Input
                    id={`playing-${unit}`}
                    name={unit}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={unit === "hours" ? 24 : 59}
                    value={length[unit]}
                    onChange={(event) => setLength({ ...length, [unit]: event.target.value })}
                    className="font-mono text-lg"
                  />
                </div>
              ))}
            </div>
            <FieldError message={state?.fields?.minutes} />
          </fieldset>
        ) : (
          <p className="text-center">
            <Clock
              role="timer"
              aria-label={t("playing.clock")}
              since={since}
              now={now}
              className="font-mono text-6xl font-bold tracking-tight tabular-nums sm:text-7xl"
            />
          </p>
        )}

        <div>
          <Label htmlFor="playing-note">{t("save.note")}</Label>
          <Textarea
            id="playing-note"
            name="note"
            rows={3}
            maxLength={2000}
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              draft.keep(since, event.target.value);
            }}
            placeholder={t("playing.notePlaceholder")}
          />
          <FieldError message={state?.fields?.note} />
        </div>

        {stopped && state?.message ? (
          <p role="alert" className="text-sm font-semibold text-signal-text">
            {state.message}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          {stopped ? (
            <>
              <SubmitButton className="min-h-11 grow">{t("log.save")}</SubmitButton>
              <button
                type="button"
                onClick={() => setStopped(false)}
                className={buttonClass("secondary", "min-h-11")}
              >
                {t("playing.keepPlaying")}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={stop}
              className={buttonClass("primary", "min-h-12 grow text-base")}
            >
              <span aria-hidden="true" className="size-3 bg-current" />
              {t("playing.stop")}
            </button>
          )}
        </div>
      </form>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line pt-4 text-sm">
        <label className="flex min-h-6 items-center gap-2">
          <input
            type="checkbox"
            checked={seen}
            onChange={(event) => {
              const next = event.target.checked;
              setSeen(next);
              send(
                () => shareTimerAction(next),
                () => setSeen(!next),
              );
            }}
            className="size-4 accent-signal"
          />
          {t("playing.share")}
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (!window.confirm(t("playing.dropConfirm"))) return;
            send(async () => {
              await dropTimerAction();
              draft.keep(since, "");
              toast(t("playing.dropped"));
            });
          }}
          className="min-h-6 text-ink-muted underline hover:text-ink"
        >
          {t("playing.drop")}
        </button>
      </div>
    </div>
  );
}

function Saved({
  game,
  since,
  saved: { saveId, minutes },
}: Pick<RunningTimer, "game" | "since"> & {
  saved: NonNullable<NonNullable<SaveTimerState>["saved"]>;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    draft.keep(since, "");
    title.current?.focus();
  }, [since]);
  return (
    <div className="notch relative mx-auto max-w-md border border-line bg-surface p-6 text-center sm:p-8">
      <div className="flex justify-center">
        <GameCard game={game} size="pile" showStore={false} eager />
      </div>
      <h1 ref={title} tabIndex={-1} className="mt-5 text-2xl font-bold">
        {t("playing.saved", { time: formatMinutes(minutes) })}
      </h1>
      <p className="mt-1 text-ink-muted">{t("playing.savedBody", { title: game.title })}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-3">
        <Link href={`/saves/${saveId}`} className={buttonClass("primary")}>
          {t("log.viewPlaythrough")}
        </Link>
        <Link href="/" className={buttonClass("secondary")}>
          {t("nav.home")}
        </Link>
      </div>
      <SaveBurst />
    </div>
  );
}
